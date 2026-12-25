-- Rooms for up to four people playing Cá ngựa. The server rolls the die, so nobody can choose their number,
-- and it knows the rules, so it can also play for machines and for people out of time.
-- Seats go around the board: 0 Đỏ, 1 Vàng, 2 Xanh lá, 3 Xanh dương.
create table if not exists private.horse_rooms (
  id text primary key,
  turn_ms integer not null,
  level integer not null check (level between 1 and 2),
  horses integer not null check (horses between 2 and 4),
  -- Always four entries. A seat is somebody's (token), a machine's (bot) or empty.
  tokens uuid[] not null default '{null,null,null,null}',
  names text[] not null default '{"","","",""}',
  bots boolean[] not null default '{f,f,f,f}',
  -- People who stopped answering: the machine plays for them until they are back.
  away boolean[] not null default '{f,f,f,f}',
  lapses integer[] not null default '{0,0,0,0}',
  wins integer[] not null default '{0,0,0,0}',
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  game integer not null default 0,
  -- Who takes part in this game, and who began it.
  plays boolean[] not null default '{f,f,f,f}',
  first integer not null default 0,
  -- Every roll: the die, then the horse that moved or '-'. The browsers replay these.
  turns text[] not null default '{}',
  -- Four places for each seat: -1 in the stable, 0 to 55 around the board from one's own start, 56 to 61 on the steps.
  at integer[] not null default array_fill(-1, array[16]),
  side integer not null default 0,
  -- Rolled, and waiting for a horse to be chosen.
  die integer,
  step integer not null default 0,
  turn_at timestamptz,
  winner integer,
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists horse_rooms_created_at on private.horse_rooms (created_at);
alter table private.horse_rooms enable row level security;

create or replace function private.horse_seat(r private.horse_rooms, p_token uuid) returns integer
language sql immutable set search_path = '' as $$ select case when p_token is not null then array_position(r.tokens, p_token) - 1 end $$;

create or replace function private.horse_view(r private.horse_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'level', r.level, 'horses', r.horses, 'status', r.status, 'game', r.game, 'plays', to_jsonb(r.plays), 'first', r.first,
    'seats', (select jsonb_agg(case when r.tokens[i] is not null or r.bots[i] then jsonb_build_object('name', r.names[i], 'bot', r.bots[i], 'away', r.away[i], 'lapses', r.lapses[i], 'wins', r.wins[i]) end order by i) from generate_series(1, 4) i),
    'turns', to_jsonb(r.turns), 'side', r.side, 'die', r.die, 'step', r.step, 'winner', r.winner,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    'seat', private.horse_seat(r, p_token), 'says', private.heard(r.says), 'version', r.version)
$$;

create or replace function private.horse_save(r private.horse_rooms) returns private.horse_rooms
language plpgsql volatile set search_path = '' as $$
begin
  update private.horse_rooms set
    tokens = r.tokens, names = r.names, bots = r.bots, away = r.away, lapses = r.lapses, wins = r.wins, status = r.status, game = r.game, plays = r.plays, first = r.first,
    turns = r.turns, at = r.at, side = r.side, die = r.die, step = r.step, turn_at = r.turn_at, winner = r.winner, says = r.says, version = r.version + 1
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

create or replace function private.horse_locked(p_id text) returns private.horse_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.horse_rooms;
begin
  select * into r from private.horse_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

-- An even roll. random() can be guessed from earlier values; this source cannot.
create or replace function private.horse_die() returns integer
language plpgsql volatile set search_path = '' as $$
declare b integer;
begin
  loop
    b := get_byte(uuid_send(gen_random_uuid()), 0);
    if b < 252 then return b % 6 + 1; end if;
  end loop;
end $$;

-- The horse on a square of the ring, as its place in `at`, or null.
create or replace function private.horse_on(r private.horse_rooms, p_square integer) returns integer
language sql immutable set search_path = '' as $$
  select i from generate_series(1, 16) i where r.plays[(i - 1) / 4 + 1] and (i - 1) % 4 < r.horses and r.at[i] between 0 and 55 and ((i - 1) / 4 * 14 + r.at[i]) % 56 = p_square limit 1
$$;

-- Where the side to move may take this horse, or null.
create or replace function private.horse_to(r private.horse_rooms, p_horse integer, p_die integer) returns integer
language plpgsql immutable set search_path = '' as $$
declare base integer := r.side * 4; here integer; goal integer; there integer;
begin
  if p_horse not between 0 and r.horses - 1 then return null; end if;
  here := r.at[base + p_horse + 1];
  if here = -1 then
    if p_die not in (1, 6) then return null; end if;
    goal := 0;
  elsif here <= 55 then goal := here + p_die;
  elsif p_die = here - 54 then goal := here + 1;
  end if;
  if goal is null or (here < 55 and goal > 55) or goal > 61 then return null; end if;
  if here >= 55 then
    if exists (select 1 from generate_series(0, r.horses - 1) h where h <> p_horse and r.at[base + h + 1] > here and r.at[base + h + 1] <= goal) then return null; end if;
    return goal;
  end if;
  if here <> -1 and exists (select 1 from generate_series(here + 1, goal - 1) x where private.horse_on(r, (r.side * 14 + x) % 56) is not null) then return null; end if;
  there := private.horse_on(r, (r.side * 14 + goal) % 56);
  if (there - 1) / 4 = r.side then return null; end if;
  return goal;
end $$;

-- Other sides' horses that could reach this place with one roll.
create or replace function private.horse_danger(r private.horse_rooms, p_at integer) returns integer
language sql immutable set search_path = '' as $$
  select case when p_at not between 0 and 55 then 0 else (
    select count(*)::integer from (select r.at[i] as x, ((r.side * 14 + p_at) - ((i - 1) / 4 * 14 + r.at[i]) + 112) % 56 as gap
      from generate_series(1, 16) i where r.plays[(i - 1) / 4 + 1] and (i - 1) / 4 <> r.side and (i - 1) % 4 < r.horses and r.at[i] between 0 and 55) o
    where gap between 1 and 6 and x + gap <= 55) end
$$;

-- The horse a machine would move, or null when none may. The browsers count the same way (worth in horses.ts).
create or replace function private.horse_pick(r private.horse_rooms, p_die integer, p_level integer) returns integer
language plpgsql immutable set search_path = '' as $$
declare h integer; here integer; goal integer; there integer; v integer; top integer; best integer;
begin
  for h in 0 .. r.horses - 1 loop
    goal := private.horse_to(r, h, p_die);
    continue when goal is null;
    here := r.at[r.side * 4 + h + 1];
    v := goal - greatest(0, here);
    if goal <= 55 then
      there := private.horse_on(r, (r.side * 14 + goal) % 56);
      if there is not null then v := v + case p_level when 1 then -200 else 60 + r.at[there] end; end if;
    end if;
    v := v + case when here = -1 then 45 when here >= 55 then 20 when goal = 55 then 40 else 0 end;
    if p_level > 1 then
      if here <> -1 then v := v + private.horse_danger(r, here) * (10 + here / 2); end if;
      v := v - private.horse_danger(r, goal) * (10 + goal / 2);
    end if;
    if top is null or v > top then top := v; best := h; end if;
  end loop;
  return best;
end $$;

-- Finishes a roll: moves the horse, sends a kicked one home, and passes the turn on unless it was a one or a six.
create or replace function private.horse_play(r private.horse_rooms, p_die integer, p_horse integer) returns private.horse_rooms
language plpgsql volatile set search_path = '' as $$
declare goal integer; there integer; base integer := r.side * 4;
begin
  if p_horse is not null then
    goal := private.horse_to(r, p_horse, p_die);
    if goal is null then raise exception 'BAD_INPUT'; end if;
    if goal <= 55 then there := private.horse_on(r, (r.side * 14 + goal) % 56); end if;
    if there is not null then r.at[there] := -1; end if;
    r.at[base + p_horse + 1] := goal;
  end if;
  r.turns := r.turns || (p_die::text || coalesce(p_horse::text, '-'));
  r.die := null; r.step := r.step + 1; r.turn_at := clock_timestamp();
  if not exists (select 1 from generate_series(1, r.horses) h where r.at[base + h] <= 61 - r.horses) then
    r.status := 'over'; r.winner := r.side; r.turn_at := null; r.wins[r.side + 1] := r.wins[r.side + 1] + 1;
  elsif p_die not in (1, 6) then
    select s into r.side from (select n, (r.side + n) % 4 as s from generate_series(1, 4) n) x where r.plays[s + 1] order by n limit 1;
  end if;
  return r;
end $$;

-- Rolls for the side to move. With nothing to choose the roll is played at once.
create or replace function private.horse_throw(r private.horse_rooms) returns private.horse_rooms
language plpgsql volatile set search_path = '' as $$
declare d integer := private.horse_die(); n integer; h integer;
begin
  -- Horses in the stable are all the same, so they count as one choice.
  select count(distinct case when r.at[r.side * 4 + x + 1] = -1 then -1 else x end), min(x) into n, h from generate_series(0, r.horses - 1) x where private.horse_to(r, x, d) is not null;
  if n < 2 then return private.horse_play(r, d, h); end if;
  r.die := d; r.step := r.step + 1; r.turn_at := clock_timestamp();
  return r;
end $$;

create or replace function public.horse_create(p_token uuid, p_turn integer, p_level integer, p_horses integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms;
begin
  if p_token is null or p_turn is null or p_turn not between 10 and 120 or p_level is null or p_level not between 1 and 2 or p_horses is null or p_horses not between 2 and 4 then raise exception 'BAD_INPUT'; end if;
  delete from private.horse_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.horse_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.horse_rooms (id, turn_ms, level, horses) values ('6' || private.new_id(), p_turn * 1000, p_level, p_horses) returning * into r;
  return private.horse_view(r, p_token);
end $$;

create or replace function public.horse_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.horse_rooms;
begin
  select * into r from private.horse_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.horse_view(r, p_token);
end $$;

-- Sits down, or changes seats between games. During a game people may only take over from a machine.
-- Without a seat: the first free one, or for somebody already here, back to playing for themselves.
create or replace function public.horse_join(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms := private.horse_locked(p_id); i integer := array_position(r.tokens, p_token); want integer := p_seat + 1; called text;
begin
  if p_token is null or want not between 1 and 4 then raise exception 'BAD_INPUT'; end if;
  if i is not null and (want is null or want = i or r.status = 'playing') then
    if r.away[i] then r.away[i] := false; r.lapses[i] := 0; r := private.horse_save(r); end if;
    return private.horse_view(r, p_token);
  end if;
  if want is null then
    select s into want from unnest('{1,3,2,4}'::integer[]) with ordinality as x(s, n) where r.tokens[s] is null and (r.status <> 'playing' or r.plays[s]) order by r.bots[s], n limit 1;
    if want is null then raise exception 'FOUR_FULL'; end if;
  elsif r.tokens[want] is not null or (r.status = 'playing' and not r.plays[want]) then raise exception 'SEAT_TAKEN'; end if;
  called := left(coalesce(p_name, ''), 24);
  if i is not null then
    called := r.names[i];
    r.tokens[i] := null; r.names[i] := '';
    r.wins[want] := r.wins[i]; r.wins[i] := 0;
  else r.wins[want] := 0; end if;
  r.tokens[want] := p_token; r.names[want] := called; r.bots[want] := false; r.away[want] := false; r.lapses[want] := 0;
  return private.horse_view(private.horse_save(r), p_token);
end $$;

-- Between games anybody seated may put a machine into an empty seat or take it out again.
create or replace function public.horse_bot(p_id text, p_token uuid, p_seat integer, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms := private.horse_locked(p_id);
begin
  if private.horse_seat(r, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if p_seat is null or p_seat not between 0 and 3 or p_on is null then raise exception 'BAD_INPUT'; end if;
  if r.status <> 'playing' and r.tokens[p_seat + 1] is null and r.bots[p_seat + 1] <> p_on then
    r.bots[p_seat + 1] := p_on; r.wins[p_seat + 1] := 0;
    r := private.horse_save(r);
  end if;
  return private.horse_view(r, p_token);
end $$;

create or replace function public.horse_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms := private.horse_locked(p_id);
begin
  if private.horse_seat(r, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status <> 'playing' then
    select array_agg(r.tokens[i] is not null or r.bots[i] order by i) into r.plays from generate_series(1, 4) i;
    if cardinality(array_positions(r.plays, true)) < 2 then raise exception 'BAD_INPUT'; end if;
    r.status := 'playing'; r.game := r.game + 1; r.turns := '{}'; r.at := array_fill(-1, array[16]); r.die := null; r.winner := null;
    r.away := '{f,f,f,f}'; r.lapses := '{0,0,0,0}'; r.step := r.step + 1; r.turn_at := clock_timestamp();
    select i - 1 into r.first from generate_series(1, 4) i where r.plays[i] order by gen_random_uuid() limit 1;
    r.side := r.first;
    r := private.horse_save(r);
  end if;
  return private.horse_view(r, p_token);
end $$;

-- `p_step` is what the player saw, so a stale or repeated request changes nothing.
create or replace function public.horse_roll(p_id text, p_token uuid, p_step integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms := private.horse_locked(p_id); me integer := private.horse_seat(r, p_token);
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.side = me and r.die is null and r.step = p_step then
    r.away[me + 1] := false; r.lapses[me + 1] := 0;
    r := private.horse_save(private.horse_throw(r));
  end if;
  return private.horse_view(r, p_token);
end $$;

create or replace function public.horse_move(p_id text, p_token uuid, p_step integer, p_horse integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms := private.horse_locked(p_id); me integer := private.horse_seat(r, p_token);
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.side = me and r.die is not null and r.step = p_step then
    if p_horse is null then raise exception 'BAD_INPUT'; end if;
    r.away[me + 1] := false; r.lapses[me + 1] := 0;
    r := private.horse_save(private.horse_play(r, r.die, p_horse));
  end if;
  return private.horse_view(r, p_token);
end $$;

-- The server has no clock of its own: anybody seated may say that a machine is to move or that a person's time is up.
-- Out of time once, the app plays that turn; twice in a row, the machine plays for them until they are back.
create or replace function public.horse_tick(p_id text, p_token uuid, p_step integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms := private.horse_locked(p_id); i integer := r.side + 1; machine boolean; passed interval := clock_timestamp() - r.turn_at;
begin
  if private.horse_seat(r, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.step = p_step then
    machine := r.tokens[i] is null or r.away[i];
    if passed < (case when machine then 500 else r.turn_ms end) * interval '1 millisecond' then return private.horse_view(r, p_token); end if;
    if not machine then
      r.lapses[i] := r.lapses[i] + 1;
      r.away[i] := r.lapses[i] > 1;
    end if;
    if r.die is null then r := private.horse_throw(r); end if;
    if r.die is not null then r := private.horse_play(r, r.die, private.horse_pick(r, r.die, case when r.tokens[i] is null then r.level else 2 end)); end if;
    r := private.horse_save(r);
  end if;
  return private.horse_view(r, p_token);
end $$;

-- Leaving a running game gives the horses to a machine; anybody may take them over again.
create or replace function public.horse_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.horse_rooms := private.horse_locked(p_id); i integer := array_position(r.tokens, p_token);
begin
  if i is not null then
    r.tokens[i] := null; r.names[i] := ''; r.away[i] := false; r.lapses[i] := 0; r.wins[i] := 0; r.bots[i] := r.status = 'playing';
    r := private.horse_save(r);
  end if;
  return private.horse_view(r, p_token);
end $$;

create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; q private.four_rooms; t private.poker_rooms; h private.horse_rooms; next jsonb;
begin
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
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

revoke all on private.horse_rooms from public;
revoke execute on all functions in schema private from public;
revoke execute on function public.horse_create(uuid, integer, integer, integer), public.horse_state(text, uuid), public.horse_join(text, uuid, text, integer), public.horse_bot(text, uuid, integer, boolean), public.horse_start(text, uuid),
  public.horse_roll(text, uuid, integer), public.horse_move(text, uuid, integer, integer), public.horse_tick(text, uuid, integer), public.horse_leave(text, uuid) from public;
grant execute on function public.horse_create(uuid, integer, integer, integer), public.horse_state(text, uuid), public.horse_join(text, uuid, text, integer), public.horse_bot(text, uuid, integer, boolean), public.horse_start(text, uuid),
  public.horse_roll(text, uuid, integer), public.horse_move(text, uuid, integer, integer), public.horse_tick(text, uuid, integer), public.horse_leave(text, uuid) to anon, authenticated;
