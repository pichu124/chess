-- Rooms for up to four people playing Vượt Tường. Separate from private.rooms, which stays as it is.
-- As there, the table is closed, a seat is held by a secret token, and the server knows the turns and
-- the time but not the rules of walking: each browser checks the moves it receives.
create table if not exists private.four_rooms (
  id text primary key,
  turn_ms integer not null,
  -- How strong the machines in the empty seats are.
  level integer not null,
  -- Seats go clockwise: 0 Xanh, 1 Tím, 2 Cam, 3 Hồng. Always four entries.
  tokens uuid[] not null,
  names text[] not null,
  host integer not null default 0,
  first integer not null default 0,
  -- Steps, walls, 'pass', and '-0' to '-3' for a seat that left.
  moves text[] not null default '{}',
  gone boolean[] not null default '{f,f,f,f}',
  -- Turns in a row that ran out of time.
  lapses integer[] not null default '{0,0,0,0}',
  side integer not null default 0,
  turn_at timestamptz,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  winner integer check (winner between 0 and 3),
  reason text check (reason in ('goal', 'threefold', 'last', 'empty')),
  next_id text,
  version integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists four_rooms_created_at on private.four_rooms (created_at);
alter table private.four_rooms enable row level security;

create or replace function private.four_seat(r private.four_rooms, p_token uuid) returns integer
language sql immutable set search_path = '' as $$
  -- Without the check, no token at all would match the empty token of a machine's seat.
  select case when p_token is not null then array_position(r.tokens, p_token) - 1 end
$$;

-- Everything a player may see. Tokens never leave the database.
create or replace function private.four_view(r private.four_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'level', r.level, 'names', to_jsonb(r.names),
    'people', (select jsonb_agg(t is not null order by n) from unnest(r.tokens) with ordinality as x(t, n)),
    'host', r.host, 'first', r.first, 'moves', to_jsonb(r.moves), 'gone', to_jsonb(r.gone), 'lapses', to_jsonb(r.lapses), 'side', r.side,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    'status', r.status, 'winner', r.winner, 'reason', r.reason, 'nextId', r.next_id, 'version', r.version,
    'seat', private.four_seat(r, p_token))
$$;

create or replace function private.four_save(r private.four_rooms) returns private.four_rooms
language plpgsql volatile set search_path = '' as $$
begin
  update private.four_rooms set
    tokens = r.tokens, names = r.names, host = r.host, first = r.first, moves = r.moves, gone = r.gone, lapses = r.lapses, side = r.side,
    turn_at = r.turn_at, status = r.status, winner = r.winner, reason = r.reason, next_id = r.next_id, version = r.version + 1
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

create or replace function private.four_locked(p_id text) returns private.four_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.four_rooms;
begin
  select * into r from private.four_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

create or replace function private.four_next(r private.four_rooms) returns integer
language sql immutable set search_path = '' as $$
  select coalesce((select s from (select n, (r.side + n) % 4 as s from generate_series(1, 4) n) x where not r.gone[s + 1] order by n limit 1), r.side)
$$;

-- Takes one seat out of a running game and ends it when nobody is left to play on.
create or replace function private.four_drop(r private.four_rooms, p_seat integer) returns private.four_rooms
language plpgsql volatile set search_path = '' as $$
declare here integer;
begin
  r.moves := r.moves || ('-' || p_seat);
  r.gone[p_seat + 1] := true;
  if r.side = p_seat then r.side := private.four_next(r); r.turn_at := clock_timestamp(); end if;
  select count(*) into here from generate_series(1, 4) i where not r.gone[i];
  if here < 2 then
    r.winner := r.side; r.reason := 'last';
    select i - 1 into r.winner from generate_series(1, 4) i where not r.gone[i];
  elsif not exists (select 1 from generate_series(1, 4) i where not r.gone[i] and r.tokens[i] is not null) then
    r.reason := 'empty';
  end if;
  if r.reason is not null then r.status := 'over'; r.turn_at := null; end if;
  return private.four_save(r);
end $$;

create or replace function private.four_new(p_token uuid, p_name text, p_turn_ms integer, p_level integer) returns private.four_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.four_rooms;
begin
  delete from private.four_rooms where created_at < now() - interval '7 days';
  -- Tokens are free to make, so this slows abuse rather than stopping it.
  if (select count(*) from private.four_rooms where created_at > now() - interval '1 minute' and p_token = any (tokens)) >= 30
     or (select count(*) from private.four_rooms where created_at > now() - interval '1 minute') >= 600 then
    raise exception 'TOO_MANY_ROOMS';
  end if;
  -- Nine characters starting with 4: a code typed by hand shows which kind of room it is.
  insert into private.four_rooms (id, turn_ms, level, tokens, names)
  values ('4' || private.new_id(), p_turn_ms, p_level, array[p_token, null, null, null]::uuid[], array[left(coalesce(p_name, ''), 24), '', '', ''])
  returning * into r;
  return r;
end $$;

create or replace function public.four_create(p_token uuid, p_name text, p_turn integer, p_level integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_token is null or p_turn is null or p_turn not between 10 and 600 or p_level is null or p_level not between 1 and 3 then raise exception 'BAD_INPUT'; end if;
  return private.four_view(private.four_new(p_token, p_name, p_turn * 1000, p_level), p_token);
end $$;

create or replace function public.four_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.four_rooms;
begin
  select * into r from private.four_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.four_view(r, p_token);
end $$;

-- Takes the next free seat, across from the first one before the sides. Someone already seated gets their seat back.
create or replace function public.four_join(p_id text, p_token uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.four_rooms := private.four_locked(p_id); s integer;
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if private.four_seat(r, p_token) is null then
    if r.status <> 'waiting' then raise exception 'ROOM_STARTED'; end if;
    select x into s from unnest(array[0, 2, 1, 3]) with ordinality as o(x, n) where r.tokens[x + 1] is null order by n limit 1;
    if s is null then raise exception 'FOUR_FULL'; end if;
    r.tokens[s + 1] := p_token; r.names[s + 1] := left(coalesce(p_name, ''), 24);
    r := private.four_save(r);
  end if;
  return private.four_view(r, p_token);
end $$;

-- The host starts whenever they like; machines take the seats still empty.
create or replace function public.four_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.four_rooms := private.four_locked(p_id); s integer := private.four_seat(r, p_token);
begin
  if s is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'waiting' and s = r.host then
    r.status := 'playing'; r.first := floor(random() * 4)::integer; r.side := r.first; r.turn_at := clock_timestamp();
    r := private.four_save(r);
  end if;
  return private.four_view(r, p_token);
end $$;

-- p_ply is how many moves the player saw, so a stale or repeated request changes nothing.
-- One's own move, or a machine's sent by anyone playing. p_late: the person to move ran out of time, and
-- anyone may send the step the app takes for them; the second time in a row they are out instead.
-- p_reason is set when the move ends the game: whoever moved is home, or the position came back a third time.
create or replace function public.four_move(p_id text, p_token uuid, p_ply integer, p_move text, p_reason text default null, p_late boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r private.four_rooms := private.four_locked(p_id); me integer := private.four_seat(r, p_token); person boolean;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status <> 'playing' or p_ply is distinct from cardinality(r.moves) or r.gone[me + 1] then return private.four_view(r, p_token); end if;
  if p_move is null or p_move !~ '^([a-i][1-9]|[a-h][1-8][hv]|pass)$' or cardinality(r.moves) >= 2000 or p_reason not in ('goal', 'threefold') then raise exception 'BAD_INPUT'; end if;
  person := r.tokens[r.side + 1] is not null;
  if person and coalesce(p_late, false) then
    if clock_timestamp() < r.turn_at + r.turn_ms * interval '1 millisecond' then return private.four_view(r, p_token); end if;
    if r.lapses[r.side + 1] >= 1 then return private.four_view(private.four_drop(r, r.side), p_token); end if;
    r.lapses[r.side + 1] := r.lapses[r.side + 1] + 1;
  elsif person and me <> r.side then return private.four_view(r, p_token);
  else r.lapses[r.side + 1] := 0; end if;
  r.moves := r.moves || p_move;
  if p_reason is not null then
    r.status := 'over'; r.reason := p_reason; r.turn_at := null;
    if p_reason = 'goal' then r.winner := r.side; end if;
  else r.side := private.four_next(r); r.turn_at := clock_timestamp(); end if;
  return private.four_view(private.four_save(r), p_token);
end $$;

-- Before the start this frees the seat, and the room goes on under someone else or is gone with the last one.
create or replace function public.four_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.four_rooms := private.four_locked(p_id); me integer := private.four_seat(r, p_token);
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'waiting' then
    r.tokens[me + 1] := null; r.names[me + 1] := '';
    if array_position(r.tokens, null) is not null and num_nonnulls(r.tokens[1], r.tokens[2], r.tokens[3], r.tokens[4]) = 0 then
      delete from private.four_rooms where id = r.id;
      return private.four_view(r, p_token);
    end if;
    if r.host = me then select i - 1 into r.host from generate_series(1, 4) i where r.tokens[i] is not null order by i limit 1; end if;
    r := private.four_save(r);
  elsif r.status = 'playing' and not r.gone[me + 1] then r := private.four_drop(r, me); end if;
  return private.four_view(r, p_token);
end $$;

-- Another game with the same settings: the first to ask opens the room, the others join it. Returns that new room.
-- Whoever finds that game already finished opens the next one.
create or replace function public.four_again(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.four_rooms := private.four_locked(p_id); me integer := private.four_seat(r, p_token); fresh private.four_rooms;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status <> 'over' then return private.four_view(r, p_token); end if;
  if r.next_id is not null and exists (select 1 from private.four_rooms where id = r.next_id and (status <> 'over' or p_token = any (tokens))) then
    return public.four_join(r.next_id, p_token, r.names[me + 1]);
  end if;
  fresh := private.four_new(p_token, r.names[me + 1], r.turn_ms, r.level);
  r.next_id := fresh.id;
  perform private.four_save(r);
  return private.four_view(fresh, p_token);
end $$;

revoke all on private.four_rooms from public;
revoke execute on function private.four_seat(private.four_rooms, uuid), private.four_view(private.four_rooms, uuid), private.four_save(private.four_rooms),
  private.four_locked(text), private.four_next(private.four_rooms), private.four_drop(private.four_rooms, integer), private.four_new(uuid, text, integer, integer) from public;
revoke execute on function public.four_create(uuid, text, integer, integer), public.four_state(text, uuid), public.four_join(text, uuid, text), public.four_start(text, uuid),
  public.four_move(text, uuid, integer, text, text, boolean), public.four_leave(text, uuid), public.four_again(text, uuid) from public;
grant execute on function public.four_create(uuid, text, integer, integer), public.four_state(text, uuid), public.four_join(text, uuid, text), public.four_start(text, uuid),
  public.four_move(text, uuid, integer, text, text, boolean), public.four_leave(text, uuid), public.four_again(text, uuid) to anon, authenticated;
