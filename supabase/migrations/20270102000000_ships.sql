-- Rooms for two people playing Bắn tàu. The server keeps both fleets and says only what a shot found,
-- so nobody can look up where the other's ships are. Apply after 20270101000000_flip.sql.
-- Seats count from 1 in here and from 0 in what the browser gets. A cell is y * 10 + x; a ship is its first cell * 2, plus 1 when upright.
create table if not exists private.ship_rooms (
  id text primary key,
  turn_ms integer not null,
  -- Whoever hits fires again.
  again boolean not null,
  tokens uuid[] not null default '{null,null}',
  names text[] not null default '{"",""}',
  status text not null default 'waiting' check (status in ('waiting', 'placing', 'playing', 'over')),
  round integer not null default 1,
  first integer not null default 1,
  -- Five ships for each seat, empty until that player is ready.
  fleets integer[] not null default array_fill(null::integer, '{10}'),
  -- Every shot in order: seat * 100 + cell.
  shots integer[] not null default '{}',
  turn integer not null default 1,
  turn_at timestamptz,
  lapses integer[] not null default '{0,0}',
  winner integer,
  reason text,
  wins integer[] not null default '{0,0}',
  -- Wants another round.
  ready boolean[] not null default '{f,f}',
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ship_rooms_created_at on private.ship_rooms (created_at);
alter table private.ship_rooms enable row level security;

-- The cells under a ship, or null when it would stick out of the sea.
create or replace function private.ship_cells(p_ship integer, p_code integer) returns integer[]
language sql immutable set search_path = '' as $$
  select case when p_code between 0 and 199 and (case when p_code % 2 = 1 then p_code / 20 else (p_code / 2) % 10 end) + n <= 10
    then array(select p_code / 2 + i * case when p_code % 2 = 1 then 10 else 1 end from generate_series(0, n - 1) i) end
  from (select ('{5,4,3,3,2}'::integer[])[p_ship] as n) x
$$;

create or replace function private.ship_fair(p_fleet integer[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(array_ndims(p_fleet) = 1 and array_lower(p_fleet, 1) = 1 and cardinality(p_fleet) = 5
    and (select count(distinct c) = 17 from generate_series(1, 5) i, unnest(private.ship_cells(i, p_fleet[i])) c), false)
$$;

create or replace function private.ship_random() returns integer[]
language plpgsql volatile set search_path = '' as $$
declare fleet integer[] := '{}'; taken integer[] := '{}'; code integer; i integer;
begin
  for i in 1..5 loop
    -- random() can be guessed from earlier values; this source cannot.
    select x into code from generate_series(0, 199) x where private.ship_cells(i, x) is not null and not private.ship_cells(i, x) && taken order by gen_random_uuid() limit 1;
    fleet := fleet || code; taken := taken || private.ship_cells(i, code);
  end loop;
  return fleet;
end $$;

-- The ships of a seat that lie at the bottom.
create or replace function private.ship_sunk(r private.ship_rooms, p_seat integer) returns boolean[]
language sql immutable set search_path = '' as $$
  select array_agg(coalesce(private.ship_cells(i, r.fleets[5 * p_seat - 5 + i]) <@ array(select s % 100 from unnest(r.shots) s where s / 100 = 3 - p_seat), false) order by i) from generate_series(1, 5) i
$$;

create or replace function private.ship_view(r private.ship_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', case when r.status = 'placing' then 120000 else r.turn_ms end, 'again', r.again, 'status', r.status, 'round', r.round,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    'names', to_jsonb(r.names), 'here', (select jsonb_agg(r.tokens[i] is not null order by i) from generate_series(1, 2) i),
    'placed', (select jsonb_agg(r.fleets[5 * i] is not null order by i) from generate_series(1, 2) i),
    'seat', me - 1, 'turn', case when r.status = 'playing' then r.turn - 1 end,
    -- For each seat its own waters: what was fired at them, and of the ships only those that anybody asking may know.
    'seas', (select jsonb_agg(jsonb_build_object(
        'shots', (select coalesce(jsonb_agg(jsonb_build_object('cell', s % 100, 'hit', exists (select 1 from generate_series(1, 5) i where s % 100 = any (private.ship_cells(i, r.fleets[5 * k - 5 + i])))) order by n), '[]')
          from unnest(r.shots) with ordinality as x(s, n) where s / 100 = 3 - k),
        'ships', (select jsonb_agg(case when k = me or sunk[i] or r.status = 'over' then r.fleets[5 * k - 5 + i] end order by i) from generate_series(1, 5) i),
        'sunk', to_jsonb(sunk)) order by k)
      from generate_series(1, 2) k, lateral (select private.ship_sunk(r, k) as sunk) z),
    'count', cardinality(r.shots), 'last', r.shots[cardinality(r.shots)] / 100 - 1, 'lapses', r.lapses[me],
    'winner', r.winner - 1, 'reason', r.reason, 'wins', to_jsonb(r.wins), 'ready', to_jsonb(r.ready),
    'says', private.heard(r.says), 'version', r.version)
  from (select case when p_token is not null then array_position(r.tokens, p_token) end as me) m
$$;

create or replace function private.ship_locked(p_id text) returns private.ship_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.ship_rooms;
begin
  select * into r from private.ship_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

create or replace function private.ship_save(r private.ship_rooms) returns private.ship_rooms
language plpgsql volatile set search_path = '' as $$
begin
  update private.ship_rooms set (tokens, names, status, round, first, fleets, shots, turn, turn_at, lapses, winner, reason, wins, ready, says, version)
    = (r.tokens, r.names, r.status, r.round, r.first, r.fleets, r.shots, r.turn, r.turn_at, r.lapses, r.winner, r.reason, r.wins, r.ready, r.says, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

-- Both fleets are out: the first shot. A moment is added to every turn for the shell to fall.
create or replace function private.ship_begin(r private.ship_rooms) returns private.ship_rooms
language plpgsql volatile set search_path = '' as $$
begin
  if r.status = 'placing' and r.fleets[5] is not null and r.fleets[10] is not null then
    r.status := 'playing'; r.turn := r.first; r.turn_at := clock_timestamp() + interval '1 second';
  end if;
  return r;
end $$;

create or replace function private.ship_end(r private.ship_rooms, p_winner integer, p_reason text) returns private.ship_rooms
language plpgsql immutable set search_path = '' as $$
begin
  r.status := 'over'; r.winner := p_winner; r.reason := p_reason; r.turn_at := null; r.ready := '{f,f}'; r.wins[p_winner] := r.wins[p_winner] + 1;
  return r;
end $$;

-- A new round. Whoever fired second now fires first.
create or replace function private.ship_round(r private.ship_rooms) returns private.ship_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r.status := 'placing'; r.round := r.round + 1; r.first := 3 - r.first; r.fleets := array_fill(null::integer, '{10}'); r.shots := '{}';
  r.lapses := '{0,0}'; r.winner := null; r.reason := null; r.ready := '{f,f}'; r.turn_at := clock_timestamp();
  return r;
end $$;

create or replace function public.ship_create(p_token uuid, p_name text, p_turn integer, p_again boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms;
begin
  if p_token is null or p_turn is null or p_turn not between 15 and 120 or p_again is null then raise exception 'BAD_INPUT'; end if;
  delete from private.ship_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.ship_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.ship_rooms (id, turn_ms, again, tokens, names, first)
  values ('8' || private.new_id(), p_turn * 1000, p_again, array[p_token, null], array[left(coalesce(p_name, ''), 24), ''], 1 + floor(random() * 2)::integer) returning * into r;
  return private.ship_view(r, p_token);
end $$;

create or replace function public.ship_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.ship_rooms;
begin
  select * into r from private.ship_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.ship_view(r, p_token);
end $$;

create or replace function public.ship_join(p_id text, p_token uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms := private.ship_locked(p_id); i integer;
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if array_position(r.tokens, p_token) is null then
    i := case when r.tokens[1] is null then 1 when r.tokens[2] is null then 2 end;
    if i is null then raise exception 'ROOM_FULL'; end if;
    r.tokens[i] := p_token; r.names[i] := left(coalesce(p_name, ''), 24); r.wins := '{0,0}'; r.lapses := '{0,0}';
    if r.tokens[3 - i] is not null then
      -- Somebody new after a finished round starts a new one; in a room that was waiting, the fleet already laid out stays.
      if r.status = 'over' then r := private.ship_round(r); else r.status := 'placing'; r.turn_at := clock_timestamp(); end if;
    elsif r.status = 'over' then r := private.ship_round(r); r.status := 'waiting'; r.turn_at := null; end if;
    r := private.ship_save(r);
  end if;
  return private.ship_view(r, p_token);
end $$;

-- Lays out one's fleet, or takes it back (`p_fleet` null) while the other is still at it.
create or replace function public.ship_place(p_id text, p_token uuid, p_round integer, p_fleet integer[]) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms := private.ship_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if p_fleet is not null and not private.ship_fair(p_fleet) then raise exception 'BAD_INPUT'; end if;
  if r.status in ('waiting', 'placing') and r.round = p_round then
    r.fleets := r.fleets[1 : 5 * i - 5] || coalesce(p_fleet, array_fill(null::integer, '{5}')) || r.fleets[5 * i + 1 : 10];
    r := private.ship_save(private.ship_begin(r));
  end if;
  return private.ship_view(r, p_token);
end $$;

-- `p_count`: how many shots there were when this one was aimed, so that a shot sent twice counts once.
create or replace function public.ship_shoot(p_id text, p_token uuid, p_count integer, p_cell integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms := private.ship_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end; hit boolean;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.turn = i and cardinality(r.shots) = p_count then
    if p_cell is null or p_cell not between 0 and 99 or 100 * i + p_cell = any (r.shots) then raise exception 'BAD_INPUT'; end if;
    r.shots := r.shots || (100 * i + p_cell); r.lapses[i] := 0;
    hit := exists (select 1 from generate_series(1, 5) k where p_cell = any (private.ship_cells(k, r.fleets[10 - 5 * i + k])));
    if hit and true = all (private.ship_sunk(r, 3 - i)) then r := private.ship_end(r, i, 'sunk');
    else
      if not (hit and r.again) then r.turn := 3 - i; end if;
      r.turn_at := clock_timestamp() + interval '1.5 seconds';
    end if;
    r := private.ship_save(r);
  end if;
  return private.ship_view(r, p_token);
end $$;

-- The server has no clock of its own: anybody seated may say that the time is up. A moment is left for shots on their way.
-- A player out of time loses the turn, and the third time running the round. Fleets not laid out in time are laid out at random.
create or replace function public.ship_tick(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms := private.ship_locked(p_id); i integer;
begin
  if p_token is null or array_position(r.tokens, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and clock_timestamp() >= r.turn_at + (r.turn_ms + 1500) * interval '1 millisecond' then
    r.lapses[r.turn] := r.lapses[r.turn] + 1;
    if r.lapses[r.turn] > 2 then r := private.ship_end(r, 3 - r.turn, 'timeout');
    else r.turn := 3 - r.turn; r.turn_at := clock_timestamp(); end if;
    r := private.ship_save(r);
  elsif r.status = 'placing' and clock_timestamp() >= r.turn_at + interval '121.5 seconds' then
    for i in 1..2 loop
      if r.fleets[5 * i] is null then r.fleets := r.fleets[1 : 5 * i - 5] || private.ship_random() || r.fleets[5 * i + 1 : 10]; r.lapses[i] := 1; end if;
    end loop;
    r := private.ship_save(private.ship_begin(r));
  end if;
  return private.ship_view(r, p_token);
end $$;

create or replace function public.ship_again(p_id text, p_token uuid, p_round integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms := private.ship_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'over' and r.round = p_round and not r.ready[i] then
    r.ready[i] := true;
    -- The other may have left; then the room waits for somebody new.
    if r.tokens[3 - i] is null then r := private.ship_round(r); r.status := 'waiting'; r.turn_at := null; r.names[3 - i] := '';
    elsif r.ready[3 - i] then r := private.ship_round(r); end if;
    r := private.ship_save(r);
  end if;
  return private.ship_view(r, p_token);
end $$;

-- Gives up a round being played, and otherwise frees the seat.
create or replace function public.ship_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms := private.ship_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is not null then
    if r.status = 'playing' then r := private.ship_end(r, 3 - i, 'resign');
    else
      r.tokens[i] := null; r.ready[i] := false;
      if r.status <> 'over' then
        r.names[i] := ''; r.status := 'waiting'; r.turn_at := null;
        r.fleets := r.fleets[1 : 5 * i - 5] || array_fill(null::integer, '{5}') || r.fleets[5 * i + 1 : 10];
      -- Whoever stays and already asked for another round now waits for somebody new.
      elsif r.ready[3 - i] then r := private.ship_round(r); r.status := 'waiting'; r.turn_at := null; r.names[i] := ''; end if;
    end if;
    r := private.ship_save(r);
  end if;
  return private.ship_view(r, p_token);
end $$;

-- As before, with rooms for Bắn tàu.
create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; q private.four_rooms; t private.poker_rooms; h private.horse_rooms; b private.binh_rooms; s private.ship_rooms; next jsonb;
begin
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
  if length(p_id) = 9 and left(p_id, 1) = '8' then
    s := private.ship_locked(p_id);
    if p_token is null or array_position(s.tokens, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
    next := private.say(s.says, (array_position(s.tokens, p_token) - 1)::text, p_code);
    if next is not null then s.says := next; s := private.ship_save(s); end if;
    return private.ship_view(s, p_token);
  end if;
  if length(p_id) = 9 and left(p_id, 1) = '7' then
    b := private.binh_locked(p_id);
    if p_token is null or array_position(b.tokens, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
    next := private.say(b.says, (array_position(b.tokens, p_token) - 1)::text, p_code);
    if next is not null then b.says := next; b := private.binh_save(b); end if;
    return private.binh_view(b, p_token);
  end if;
  if length(p_id) = 9 and left(p_id, 1) = '6' then
    h := private.horse_locked(p_id);
    if private.horse_seat(h, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
    next := private.say(h.says, private.horse_seat(h, p_token)::text, p_code);
    if next is not null then h.says := next; h := private.horse_save(h); end if;
    return private.horse_view(h, p_token);
  end if;
  if length(p_id) = 9 and left(p_id, 1) = '5' then
    t := private.poker_locked(p_id);
    if private.poker_seat(t, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
    next := private.say(t.says, (private.poker_seat(t, p_token) - 1)::text, p_code);
    if next is not null then t.says := next; t := private.poker_save(t); end if;
    return private.poker_view(t, p_token);
  end if;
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

revoke all on private.ship_rooms from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.ship_create(uuid, text, integer, boolean), public.ship_state(text, uuid), public.ship_join(text, uuid, text), public.ship_place(text, uuid, integer, integer[]),
  public.ship_shoot(text, uuid, integer, integer), public.ship_tick(text, uuid), public.ship_again(text, uuid, integer), public.ship_leave(text, uuid) from public;
grant execute on function public.ship_create(uuid, text, integer, boolean), public.ship_state(text, uuid), public.ship_join(text, uuid, text), public.ship_place(text, uuid, integer, integer[]),
  public.ship_shoot(text, uuid, integer, integer), public.ship_tick(text, uuid), public.ship_again(text, uuid, integer), public.ship_leave(text, uuid) to anon, authenticated;
