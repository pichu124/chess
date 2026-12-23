-- Friend games by invite link. No accounts: each seat is held by a secret token that only
-- that player's browser knows. The table is closed; everything goes through the functions below.
create schema if not exists private;
revoke all on schema private from public;

create table if not exists private.rooms (
  id text primary key,
  base_ms integer not null,
  inc_ms integer not null,
  white_token uuid,
  black_token uuid,
  white_name text not null default '',
  black_name text not null default '',
  moves text[] not null default '{}',
  white_ms integer not null,
  black_ms integer not null,
  -- When the side to move started thinking. Null until each side has made its first move.
  turn_at timestamptz,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  result text check (result in ('1-0', '0-1', '1/2-1/2')),
  reason text,
  draw_offer text check (draw_offer in ('w', 'b')),
  rematch_offer text check (rematch_offer in ('w', 'b')),
  next_id text,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rooms_created_at on private.rooms (created_at);
alter table private.rooms enable row level security;

create or replace function private.seat(r private.rooms, p_token uuid) returns text
language sql immutable set search_path = '' as $$
  select case when p_token = r.white_token then 'w' when p_token = r.black_token then 'b' end
$$;

-- Everything a player may see. Tokens never leave the database.
create or replace function private.view(r private.rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'baseMs', r.base_ms, 'incMs', r.inc_ms, 'white', r.white_name, 'black', r.black_name,
    'moves', to_jsonb(r.moves), 'whiteMs', r.white_ms, 'blackMs', r.black_ms,
    'elapsedMs', case when r.status = 'playing' and r.turn_at is not null
      then greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint else 0 end,
    'running', r.status = 'playing' and r.turn_at is not null,
    'status', r.status, 'result', r.result, 'reason', r.reason, 'drawOffer', r.draw_offer,
    'rematchOffer', r.rematch_offer, 'nextId', r.next_id, 'version', r.version,
    'seat', private.seat(r, p_token), 'free', case when r.white_token is null then 'w' when r.black_token is null then 'b' end)
$$;

create or replace function private.new_id() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  out text := '';
  i integer;
begin
  -- Skip bytes 6 and 8: their fixed UUID version bits would make characters predictable.
  foreach i in array array[0, 1, 2, 3, 4, 5, 9, 10] loop
    out := out || substr(alphabet, get_byte(bytes, i) % 31 + 1, 1);
  end loop;
  return out;
end $$;

-- Saves a changed room and tells both browsers to refresh. The signal carries no game data.
create or replace function private.save(r private.rooms) returns private.rooms
language plpgsql volatile set search_path = '' as $$
begin
  update private.rooms set
    white_token = r.white_token, black_token = r.black_token, white_name = r.white_name, black_name = r.black_name,
    moves = r.moves, white_ms = r.white_ms, black_ms = r.black_ms, turn_at = r.turn_at, status = r.status,
    result = r.result, reason = r.reason, draw_offer = r.draw_offer, rematch_offer = r.rematch_offer,
    next_id = r.next_id, version = r.version + 1, updated_at = now()
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

create or replace function private.locked(p_id text) returns private.rooms
language plpgsql volatile set search_path = '' as $$
declare r private.rooms;
begin
  select * into r from private.rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

-- Time left for the side to move, by the server's clock.
create or replace function private.time_left(r private.rooms) returns integer
language sql volatile set search_path = '' as $$
  select (case when cardinality(r.moves) % 2 = 0 then r.white_ms else r.black_ms end
    - case when r.turn_at is null then 0 else greatest(0, extract(epoch from clock_timestamp() - r.turn_at) * 1000) end)::integer
$$;

create or replace function private.finish(r private.rooms, p_result text, p_reason text) returns private.rooms
language plpgsql volatile set search_path = '' as $$
begin
  if r.turn_at is not null then
    if cardinality(r.moves) % 2 = 0 then r.white_ms := greatest(0, private.time_left(r));
    else r.black_ms := greatest(0, private.time_left(r)); end if;
  end if;
  r.status := 'over'; r.result := p_result; r.reason := p_reason; r.turn_at := null; r.draw_offer := null;
  return private.save(r);
end $$;

create or replace function public.create_room(p_token uuid, p_name text, p_base integer, p_inc integer, p_color text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; as_white boolean;
begin
  if p_token is null or p_base is null or p_inc is null or p_base not between 30 and 10800 or p_inc not between 0 and 180 then
    raise exception 'BAD_INPUT';
  end if;
  delete from private.rooms where created_at < now() - interval '7 days';
  -- Tokens are free to make, so this slows abuse rather than stopping it.
  if (select count(*) from private.rooms where created_at > now() - interval '1 minute' and p_token in (white_token, black_token)) >= 30
     or (select count(*) from private.rooms where created_at > now() - interval '1 minute') >= 600 then
    raise exception 'TOO_MANY_ROOMS';
  end if;
  as_white := case p_color when 'w' then true when 'b' then false else random() < 0.5 end;
  insert into private.rooms (id, base_ms, inc_ms, white_ms, black_ms, white_token, black_token, white_name, black_name)
  values (private.new_id(), p_base * 1000, p_inc * 1000, p_base * 1000, p_base * 1000,
    case when as_white then p_token end, case when not as_white then p_token end,
    case when as_white then left(coalesce(p_name, ''), 24) else '' end,
    case when not as_white then left(coalesce(p_name, ''), 24) else '' end)
  returning * into r;
  return private.view(r, p_token);
end $$;

-- Takes the free seat. Someone who already has a seat simply gets it back.
create or replace function public.join_room(p_id text, p_token uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms := private.locked(p_id);
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if private.seat(r, p_token) is null then
    if r.status <> 'waiting' then raise exception 'ROOM_FULL'; end if;
    if r.white_token is null then r.white_token := p_token; r.white_name := left(coalesce(p_name, ''), 24);
    elsif r.black_token is null then r.black_token := p_token; r.black_name := left(coalesce(p_name, ''), 24);
    else raise exception 'ROOM_FULL'; end if;
    r.status := 'playing';
    r := private.save(r);
  end if;
  return private.view(r, p_token);
end $$;

create or replace function public.room_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.rooms;
begin
  select * into r from private.rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.view(r, p_token);
end $$;

-- p_ply is how many moves the player saw. A stale or repeated request changes nothing.
-- p_result/p_reason are set when the move ends the game on the board. p_bare: the opponent cannot
-- mate, so if this move turns out to be too late the game is drawn instead of lost.
create or replace function public.play_move(p_id text, p_token uuid, p_ply integer, p_move text, p_result text default null, p_reason text default null, p_bare boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms := private.locked(p_id); me text; turn text; spare integer;
begin
  me := private.seat(r, p_token);
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  turn := case when cardinality(r.moves) % 2 = 0 then 'w' else 'b' end;
  if r.status <> 'playing' or p_ply is distinct from cardinality(r.moves) or me <> turn then
    return private.view(r, p_token);
  end if;
  if p_move is null or p_move !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' or cardinality(r.moves) >= 1000 then raise exception 'BAD_INPUT'; end if;
  if (p_result is null) <> (p_reason is null)
     or (p_reason = 'checkmate' and p_result <> case me when 'w' then '1-0' else '0-1' end)
     or (p_reason in ('stalemate', 'threefold', 'insufficient', 'fifty') and p_result <> '1/2-1/2')
     or p_reason not in ('checkmate', 'stalemate', 'threefold', 'insufficient', 'fifty') then
    raise exception 'BAD_INPUT';
  end if;
  spare := private.time_left(r);
  if spare <= 0 then
    if coalesce(p_bare, false) then r := private.finish(r, '1/2-1/2', 'timeout-insufficient');
    else r := private.finish(r, case me when 'w' then '0-1' else '1-0' end, 'timeout'); end if;
    return private.view(r, p_token);
  end if;
  if r.turn_at is not null then
    if me = 'w' then r.white_ms := spare + r.inc_ms; else r.black_ms := spare + r.inc_ms; end if;
  end if;
  r.moves := r.moves || p_move;
  if r.draw_offer is distinct from me then r.draw_offer := null; end if;
  r.turn_at := case when cardinality(r.moves) >= 2 then clock_timestamp() end;
  if p_result is not null then r := private.finish(r, p_result, p_reason); else r := private.save(r); end if;
  return private.view(r, p_token);
end $$;

create or replace function public.room_action(p_id text, p_token uuid, p_action text, p_bare boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms := private.locked(p_id); me text; loser text; next private.rooms;
begin
  me := private.seat(r, p_token);
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' then
    if p_action = 'resign' then
      if cardinality(r.moves) < 2 then r := private.finish(r, '1/2-1/2', 'aborted');
      else r := private.finish(r, case me when 'w' then '0-1' else '1-0' end, 'resign'); end if;
    elsif p_action = 'draw' then
      if r.draw_offer is not null and r.draw_offer <> me then r := private.finish(r, '1/2-1/2', 'agreement');
      elsif r.draw_offer is null then r.draw_offer := me; r := private.save(r); end if;
    elsif p_action = 'decline' then
      if r.draw_offer is not null and r.draw_offer <> me then r.draw_offer := null; r := private.save(r); end if;
    elsif p_action = 'timeout' then
      -- p_bare: the side that still has time cannot mate, so the game is drawn.
      if private.time_left(r) <= 0 then
        loser := case when cardinality(r.moves) % 2 = 0 then 'w' else 'b' end;
        if coalesce(p_bare, false) then r := private.finish(r, '1/2-1/2', 'timeout-insufficient');
        else r := private.finish(r, case loser when 'w' then '0-1' else '1-0' end, 'timeout'); end if;
      end if;
    else raise exception 'BAD_INPUT'; end if;
  elsif r.status = 'over' and p_action = 'rematch' and r.next_id is null then
    if r.rematch_offer is not null and r.rematch_offer <> me then
      -- Same players, colours swapped.
      insert into private.rooms (id, base_ms, inc_ms, white_ms, black_ms, white_token, black_token, white_name, black_name, status)
      values (private.new_id(), r.base_ms, r.inc_ms, r.base_ms, r.base_ms, r.black_token, r.white_token, r.black_name, r.white_name, 'playing')
      returning * into next;
      r.next_id := next.id;
      r := private.save(r);
    elsif r.rematch_offer is null then r.rematch_offer := me; r := private.save(r); end if;
  end if;
  return private.view(r, p_token);
end $$;

revoke all on all tables in schema private from public;
revoke execute on all functions in schema private from public;
revoke execute on function public.create_room(uuid, text, integer, integer, text), public.join_room(text, uuid, text),
  public.room_state(text, uuid), public.play_move(text, uuid, integer, text, text, text, boolean),
  public.room_action(text, uuid, text, boolean) from public;
grant execute on function public.create_room(uuid, text, integer, integer, text), public.join_room(text, uuid, text),
  public.room_state(text, uuid), public.play_move(text, uuid, integer, text, text, text, boolean),
  public.room_action(text, uuid, text, boolean) to anon, authenticated;
