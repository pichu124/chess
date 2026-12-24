-- A fourth game (caro), ready-made phrases, a record per friend, and two against two at the table for four.
-- Everything is added: rooms already open and pages opened before this keep working.

alter table private.rooms drop constraint if exists rooms_sport_check;
alter table private.rooms add constraint rooms_sport_check check (sport in ('chess', 'xiangqi', 'walls', 'caro'));

-- The last few phrases said in a room, newest last. A phrase is a number the page knows the words for,
-- so nobody can send text of their own.
alter table private.rooms add column if not exists says jsonb not null default '[]';
alter table private.four_rooms add column if not exists says jsonb not null default '[]';
-- Partners sit across: 0 with 2, 1 with 3.
alter table private.four_rooms add column if not exists teams boolean not null default false;

create or replace function private.now_ms() returns bigint language sql volatile set search_path = '' as $$
  select floor(extract(epoch from clock_timestamp()) * 1000)::bigint
$$;
-- Adds a phrase, or gives null when the same seat spoke a moment ago.
create or replace function private.say(p_says jsonb, p_by text, p_code integer) returns jsonb
language sql volatile set search_path = '' as $$
  select case when exists (select 1 from jsonb_array_elements(p_says) e where e ->> 'by' = p_by and (e ->> 'at')::bigint > private.now_ms() - 1500) then null
    else (select coalesce(jsonb_agg(e order by n), '[]') from jsonb_array_elements(p_says) with ordinality as x(e, n) where n > jsonb_array_length(p_says) - 5)
      || jsonb_build_object('n', coalesce((p_says -> -1 ->> 'n')::integer, 0) + 1, 'by', p_by, 'code', p_code, 'at', private.now_ms()) end
$$;
-- What was said in the last ten seconds, each with its age instead of a clock time.
create or replace function private.heard(p_says jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg((e - 'at') || jsonb_build_object('age', a) order by n), '[]')
  from (select e, n, greatest(0, floor(extract(epoch from clock_timestamp()) * 1000)::bigint - (e ->> 'at')::bigint) as a from jsonb_array_elements(p_says) with ordinality as x(e, n)) y
  where a < 10000
$$;

-- `pair` is the same for the same two people in every room and says nothing about either of them.
-- Only the two at the board see it.
create or replace function private.view(r private.rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'sport', r.sport, 'baseMs', r.base_ms, 'incMs', r.inc_ms, 'white', r.white_name, 'black', r.black_name,
    'moves', to_jsonb(r.moves), 'whiteMs', r.white_ms, 'blackMs', r.black_ms,
    'elapsedMs', case when r.status = 'playing' and r.turn_at is not null
      then greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint else 0 end,
    'running', r.status = 'playing' and r.turn_at is not null,
    'status', r.status, 'result', r.result, 'reason', r.reason, 'drawOffer', r.draw_offer,
    'rematchOffer', r.rematch_offer, 'nextId', r.next_id, 'version', r.version,
    'seat', private.seat(r, p_token), 'free', case when r.white_token is null then 'w' when r.black_token is null then 'b' end,
    'says', private.heard(r.says),
    'pair', case when private.seat(r, p_token) is not null and r.white_token <> r.black_token then left(md5('o-co ' || least(r.white_token, r.black_token) || greatest(r.white_token, r.black_token)), 16) end)
$$;

create or replace function public.create_room(p_token uuid, p_name text, p_base integer, p_inc integer, p_color text, p_sport text default 'chess') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; as_white boolean;
begin
  if p_token is null or p_base is null or p_inc is null or p_base not between 30 and 10800 or p_inc not between 0 and 180
     or p_sport is null or p_sport not in ('chess', 'xiangqi', 'walls', 'caro') then
    raise exception 'BAD_INPUT';
  end if;
  delete from private.rooms where created_at < now() - interval '7 days';
  -- Tokens are free to make, so this slows abuse rather than stopping it.
  if (select count(*) from private.rooms where created_at > now() - interval '1 minute' and p_token in (white_token, black_token)) >= 30
     or (select count(*) from private.rooms where created_at > now() - interval '1 minute') >= 600 then
    raise exception 'TOO_MANY_ROOMS';
  end if;
  as_white := case p_color when 'w' then true when 'b' then false else random() < 0.5 end;
  insert into private.rooms (id, sport, base_ms, inc_ms, white_ms, black_ms, white_token, black_token, white_name, black_name)
  values (private.new_id(), p_sport, p_base * 1000, p_inc * 1000, p_base * 1000, p_base * 1000,
    case when as_white then p_token end, case when not as_white then p_token end,
    case when as_white then left(coalesce(p_name, ''), 24) else '' end,
    case when not as_white then left(coalesce(p_name, ''), 24) else '' end)
  returning * into r;
  return private.view(r, p_token);
end $$;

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
  if p_move is null or p_move !~ (case r.sport when 'xiangqi' then '^[a-i][0-9][a-i][0-9]$' when 'walls' then '^([a-i][1-9]|[a-h][1-8][hv])$' when 'caro' then '^[a-o]([1-9]|1[0-5])$' else '^[a-h][1-8][a-h][1-8][qrbn]?$' end) or cardinality(r.moves) >= 1000 then raise exception 'BAD_INPUT'; end if;
  if (p_result is null) <> (p_reason is null)
     or (p_reason = 'checkmate' and p_result <> case me when 'w' then '1-0' else '0-1' end)
     or (p_reason in ('threefold', 'insufficient', 'fifty') and p_result <> '1/2-1/2')
     -- Having no move draws in chess and loses in xiangqi. Endless checking loses for whoever checks,
     -- and either side can be the one completing the repetition.
     or (p_reason = 'stalemate' and p_result <> case when r.sport = 'chess' then '1/2-1/2' when me = 'w' then '1-0' else '0-1' end)
     or (p_reason = 'perpetual' and (r.sport <> 'xiangqi' or p_result = '1/2-1/2'))
     -- The wall game is won by whoever steps onto the far row, and drawn only by repetition.
     or (p_reason = 'goal' and (r.sport <> 'walls' or p_result <> case me when 'w' then '1-0' else '0-1' end))
     or (r.sport = 'walls' and p_reason not in ('goal', 'threefold'))
     -- Caro is won by whoever makes five, and drawn when the paper is full.
     or (p_reason = 'five' and p_result <> case me when 'w' then '1-0' else '0-1' end)
     or (p_reason = 'full' and p_result <> '1/2-1/2')
     or (r.sport = 'caro') <> (p_reason in ('five', 'full'))
     or p_reason not in ('checkmate', 'stalemate', 'threefold', 'insufficient', 'fifty', 'perpetual', 'goal', 'five', 'full') then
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

create or replace function private.four_view(r private.four_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'level', r.level, 'names', to_jsonb(r.names),
    'people', (select jsonb_agg(t is not null order by n) from unnest(r.tokens) with ordinality as x(t, n)),
    'host', r.host, 'first', r.first, 'moves', to_jsonb(r.moves), 'gone', to_jsonb(r.gone), 'lapses', to_jsonb(r.lapses), 'side', r.side,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    'status', r.status, 'winner', r.winner, 'reason', r.reason, 'nextId', r.next_id, 'version', r.version,
    'seat', private.four_seat(r, p_token), 'teams', r.teams, 'says', private.heard(r.says))
$$;

-- Takes one seat out of a running game and ends it when nobody is left to play on.
-- In a game of two against two a machine takes over the pawn instead, so the partner is not left alone.
create or replace function private.four_drop(r private.four_rooms, p_seat integer) returns private.four_rooms
language plpgsql volatile set search_path = '' as $$
declare here integer;
begin
  if r.teams then
    r.tokens[p_seat + 1] := null; r.names[p_seat + 1] := ''; r.lapses[p_seat + 1] := 0;
    if r.side = p_seat then r.turn_at := clock_timestamp(); end if;
    if num_nonnulls(r.tokens[1], r.tokens[2], r.tokens[3], r.tokens[4]) = 0 then r.status := 'over'; r.reason := 'empty'; r.turn_at := null; end if;
    return private.four_save(r);
  end if;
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

-- One version of each with optional last arguments: two side by side would make the old call ambiguous.
drop function if exists private.four_new(uuid, text, integer, integer);
drop function if exists public.four_create(uuid, text, integer, integer);
create or replace function private.four_new(p_token uuid, p_name text, p_turn_ms integer, p_level integer, p_teams boolean default false, p_seat integer default 0) returns private.four_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.four_rooms; t uuid[] := '{null,null,null,null}'; n text[] := '{"","","",""}';
begin
  delete from private.four_rooms where created_at < now() - interval '7 days';
  -- Tokens are free to make, so this slows abuse rather than stopping it.
  if (select count(*) from private.four_rooms where created_at > now() - interval '1 minute' and p_token = any (tokens)) >= 30
     or (select count(*) from private.four_rooms where created_at > now() - interval '1 minute') >= 600 then
    raise exception 'TOO_MANY_ROOMS';
  end if;
  t[p_seat + 1] := p_token; n[p_seat + 1] := left(coalesce(p_name, ''), 24);
  -- Nine characters starting with 4: a code typed by hand shows which kind of room it is.
  insert into private.four_rooms (id, turn_ms, level, tokens, names, host, teams)
  values ('4' || private.new_id(), p_turn_ms, p_level, t, n, p_seat, p_teams)
  returning * into r;
  return r;
end $$;

create or replace function public.four_create(p_token uuid, p_name text, p_turn integer, p_level integer, p_teams boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_token is null or p_turn is null or p_turn not between 10 and 600 or p_level is null or p_level not between 1 and 3 then raise exception 'BAD_INPUT'; end if;
  return private.four_view(private.four_new(p_token, p_name, p_turn * 1000, p_level, coalesce(p_teams, false)), p_token);
end $$;

-- Before a game of two against two people may take another seat, to choose their partner. Anyone may move to an
-- empty one; the host may also change places with somebody.
create or replace function public.four_sit(p_id text, p_token uuid, p_seat integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.four_rooms := private.four_locked(p_id); me integer := private.four_seat(r, p_token); other uuid; called text;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if p_seat is null or p_seat not between 0 and 3 then raise exception 'BAD_INPUT'; end if;
  other := r.tokens[p_seat + 1]; called := r.names[p_seat + 1];
  if r.status = 'waiting' and r.teams and p_seat <> me and (other is null or me = r.host) then
    r.tokens[p_seat + 1] := p_token; r.names[p_seat + 1] := r.names[me + 1];
    r.tokens[me + 1] := other; r.names[me + 1] := called;
    if r.host = me then r.host := p_seat; end if;
    r := private.four_save(r);
  end if;
  return private.four_view(r, p_token);
end $$;

create or replace function public.four_again(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.four_rooms := private.four_locked(p_id); me integer := private.four_seat(r, p_token); fresh private.four_rooms;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status <> 'over' then return private.four_view(r, p_token); end if;
  if r.next_id is not null and exists (select 1 from private.four_rooms where id = r.next_id and (status <> 'over' or p_token = any (tokens))) then
    -- Partners stay partners: everybody goes back to the seat they had, as long as it is free.
    if r.teams then
      fresh := private.four_locked(r.next_id);
      if fresh.status = 'waiting' and private.four_seat(fresh, p_token) is null and fresh.tokens[me + 1] is null then
        fresh.tokens[me + 1] := p_token; fresh.names[me + 1] := r.names[me + 1];
        return private.four_view(private.four_save(fresh), p_token);
      end if;
    end if;
    return public.four_join(r.next_id, p_token, r.names[me + 1]);
  end if;
  fresh := private.four_new(p_token, r.names[me + 1], r.turn_ms, r.level, r.teams, case when r.teams then me else 0 end);
  r.next_id := fresh.id;
  perform private.four_save(r);
  return private.four_view(fresh, p_token);
end $$;

-- Says one of the ready-made phrases, in either kind of room. Speaking too fast is quietly ignored.
create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; q private.four_rooms; next jsonb;
begin
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
  if length(p_id) = 9 then
    q := private.four_locked(p_id);
    if private.four_seat(q, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
    next := private.say(q.says, private.four_seat(q, p_token)::text, p_code);
    if next is not null then
      update private.four_rooms set says = next where id = q.id;
      q := private.four_save(q);
    end if;
    return private.four_view(q, p_token);
  end if;
  r := private.locked(p_id);
  if private.seat(r, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  next := private.say(r.says, private.seat(r, p_token), p_code);
  if next is not null and r.status <> 'waiting' then
    update private.rooms set says = next where id = r.id;
    r := private.save(r);
  end if;
  return private.view(r, p_token);
end $$;

revoke execute on all functions in schema private from public;
revoke execute on function public.four_create(uuid, text, integer, integer, boolean), public.four_sit(text, uuid, integer), public.say(text, uuid, integer) from public;
grant execute on function public.four_create(uuid, text, integer, integer, boolean), public.four_sit(text, uuid, integer), public.say(text, uuid, integer) to anon, authenticated;
