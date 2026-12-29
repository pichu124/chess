-- Rooms for Bầu Cua Tôm Cá, for up to eight people and machines: put points on six pictures, then three dice are uncovered.
-- Points only count who does well; there is nothing to buy or to win. Apply after 20270108000000_uno.sql.
-- Seats count from 1 in here and from 0 in what the browser gets. Pictures count from 0 as they lie on the mat:
-- deer, gourd, rooster, fish, crab, prawn. The dice are thrown only when the bowl is lifted, so nothing can be known before.
create table if not exists private.crab_rooms (
  id text primary key,
  turn_ms integer not null,
  -- The most one may put down in a round, over all pictures.
  most integer not null,
  -- Who keeps the bank: 0 the app, 1 everybody in turn, 2 the host.
  bank integer not null,
  tokens uuid[] not null default array_fill(null::uuid, '{8}'),
  names text[] not null default array_fill(''::text, '{8}'),
  bots boolean[] not null default array_fill(false, '{8}'),
  -- Did nothing for three rounds: nobody waits for them until they are back.
  away boolean[] not null default array_fill(false, '{8}'),
  lapses integer[] not null default array_fill(0, '{8}'),
  -- While playing: has put down all they want. Between rounds: has seen enough.
  ready boolean[] not null default array_fill(false, '{8}'),
  points integer[] not null default array_fill(0, '{8}'),
  played integer[] not null default array_fill(0, '{8}'),
  -- The round after which they sat down.
  since integer[] not null default array_fill(0, '{8}'),
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'between')),
  round integer not null default 0,
  step integer not null default 0,
  -- The seat with the bank, 0 for the app; and who had it last, for taking turns.
  banker integer not null default 0,
  turn integer not null default 0,
  -- Six numbers for each seat.
  bets integer[] not null default array_fill(0, '{48}'),
  began_at timestamptz,
  due_at timestamptz,
  next_at timestamptz,
  result jsonb,
  past jsonb not null default '[]',
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now(),
  owner uuid, owner_at timestamptz not null default now(), alone_at timestamptz, shut boolean not null default false, setup jsonb,
  door boolean not null default false, hush boolean not null default false
);
create index if not exists crab_rooms_created_at on private.crab_rooms (created_at);
alter table private.crab_rooms enable row level security;

create or replace function private.crab_bets(r private.crab_rooms) returns jsonb
language sql immutable set search_path = '' as $$ select jsonb_agg(to_jsonb(r.bets[i * 6 + 1 : i * 6 + 6]) order by i) from generate_series(0, 7) i $$;
create or replace function private.crab_view(r private.crab_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'most', r.most, 'bank', r.bank, 'status', r.status, 'round', r.round, 'step', r.step,
    'seats', (select jsonb_agg(case when r.tokens[i] is not null or r.bots[i] then jsonb_build_object('name', r.names[i], 'bot', r.bots[i], 'away', r.away[i], 'ready', r.ready[i], 'points', r.points[i], 'played', r.played[i], 'since', r.since[i]) end order by i) from generate_series(1, 8) i),
    'seat', me - 1, 'banker', case when r.banker > 0 then r.banker - 1 end, 'bets', private.crab_bets(r),
    'agoMs', case when r.began_at is not null then floor(extract(epoch from clock_timestamp() - r.began_at) * 1000)::bigint end,
    'leftMs', case when r.status = 'playing' then greatest(0, ceil(extract(epoch from r.due_at - clock_timestamp()) * 1000))::bigint end,
    'nextMs', case when r.next_at is not null then greatest(0, ceil(extract(epoch from r.next_at - clock_timestamp()) * 1000))::bigint end,
    'result', r.result, 'past', r.past, 'says', private.heard(r.says), 'version', r.version)
    || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token) || private.door(r.id, r.door, r.hush, p_token)
  from (select case when p_token is not null then array_position(r.tokens, p_token) end as me) m
$$;

-- Whether somebody sits there who takes part: a machine, or a person who is with us.
create or replace function private.crab_here(r private.crab_rooms, p_seat integer) returns boolean
language sql immutable set search_path = '' as $$ select r.bots[p_seat] or (r.tokens[p_seat] is not null and not r.away[p_seat]) $$;
create or replace function private.crab_people(r private.crab_rooms) returns boolean
language sql immutable set search_path = '' as $$ select exists (select 1 from generate_series(1, 8) i where r.tokens[i] is not null and not r.away[i]) $$;
-- Whether everybody has put down what they want.
create or replace function private.crab_laid(r private.crab_rooms) returns boolean
language sql immutable set search_path = '' as $$ select not exists (select 1 from generate_series(1, 8) i where i <> r.banker and r.tokens[i] is not null and not r.away[i] and not r.ready[i]) $$;

create or replace function private.crab_save(r private.crab_rooms) returns private.crab_rooms
language plpgsql volatile set search_path = '' as $$
declare soon timestamptz;
begin
  if r.status = 'between' then
    if not private.crab_people(r) then r.next_at := null; elsif r.next_at is null then r.next_at := clock_timestamp() + interval '4 seconds'; end if;
  elsif r.status = 'playing' and private.crab_laid(r) then
    -- Nobody is left to wait for: a person with the bank gets a moment to lift the bowl, otherwise it goes up by itself.
    soon := greatest(clock_timestamp() + case when r.banker > 0 and r.tokens[r.banker] is not null and not r.away[r.banker] then interval '8 seconds' else interval '1200 milliseconds' end, r.began_at + interval '6 seconds');
    if soon < r.due_at then r.due_at := soon; r.step := r.step + 1; end if;
  end if;
  update private.crab_rooms set (tokens, names, bots, away, lapses, ready, points, played, since, status, round, step, banker, turn, bets, began_at, due_at, next_at, result, past, says, version)
    = (r.tokens, r.names, r.bots, r.away, r.lapses, r.ready, r.points, r.played, r.since, r.status, r.round, r.step, r.banker, r.turn, r.bets, r.began_at, r.due_at, r.next_at, r.result, r.past, r.says, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;
create or replace function private.crab_locked(p_id text) returns private.crab_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.crab_rooms;
begin
  select * into r from private.crab_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

-- A new round: the bowl is shaken and the mat is open. Machines know at once what they want.
create or replace function private.crab_begin(r private.crab_rooms) returns private.crab_rooms
language plpgsql volatile set search_path = '' as $$
declare i integer; k integer; pick integer; stake integer; room_ integer; host integer := array_position(r.tokens, r.owner);
begin
  if not private.crab_people(r) then return r; end if;
  r.banker := 0;
  if (select count(*) from generate_series(1, 8) j where private.crab_here(r, j)) > 1 then
    if r.bank = 1 then
      select s into r.banker from (select (r.turn + j) % 8 + 1 as s, j from generate_series(0, 7) j) x where private.crab_here(r, s) order by j limit 1;
      r.turn := r.banker;
    elsif r.bank = 2 and host is not null and not r.away[host] then r.banker := host; end if;
  end if;
  r.round := r.round + 1; r.step := r.step + 1; r.status := 'playing'; r.result := null; r.next_at := null;
  r.ready := array_fill(false, '{8}'); r.bets := array_fill(0, '{48}'); r.began_at := clock_timestamp();
  -- The first moments go to the shaking.
  r.due_at := r.began_at + interval '2 seconds' + r.turn_ms * interval '1 millisecond';
  for i in 1..8 loop
    continue when not r.bots[i] or i = r.banker;
    room_ := r.most;
    for k in 1..1 + floor(random() * 3)::integer loop
      pick := (i - 1) * 6 + 1 + floor(random() * 6)::integer; stake := least(room_, (array[1, 2, 2, 5, 5, 10])[1 + floor(random() * case when r.most >= 50 then 6 else 5 end)::integer]);
      r.bets[pick] := r.bets[pick] + stake; room_ := room_ - stake;
    end loop;
    r.ready[i] := true;
  end loop;
  return r;
end $$;

-- Lifts the bowl. A picture pays as many times as it shows; one that does not show is lost to the bank.
create or replace function private.crab_lift(r private.crab_rooms) returns private.crab_rooms
language plpgsql volatile set search_path = '' as $$
declare dice integer[] := '{}'; bytes bytea; b integer; i integer; a integer; bet integer; net integer[] := array_fill(0, '{8}'); laid boolean;
begin
  while cardinality(dice) < 3 loop
    -- random() can be guessed from earlier values; this source cannot. 252 is the last multiple of six, so every picture is as likely.
    bytes := uuid_send(gen_random_uuid()); b := get_byte(bytes, 0);
    if b < 252 then dice := dice || b % 6; end if;
  end loop;
  for i in 1..8 loop
    laid := false;
    if i <> r.banker then
      for a in 0..5 loop
        bet := r.bets[(i - 1) * 6 + a + 1]; continue when bet = 0;
        laid := true; net[i] := net[i] + bet * coalesce(nullif(cardinality(array_positions(dice, a)), 0), -1);
      end loop;
      if laid then r.played[i] := r.played[i] + 1; end if;
      if r.tokens[i] is not null and not r.away[i] then r.lapses[i] := case when laid or r.ready[i] then 0 else r.lapses[i] + 1 end; r.away[i] := r.lapses[i] >= 3; end if;
    end if;
  end loop;
  if r.banker > 0 then
    net[r.banker] := -(select sum(n) from unnest(net) n);
    if exists (select 1 from unnest(r.bets) x where x > 0) then r.played[r.banker] := r.played[r.banker] + 1; end if;
  end if;
  for i in 1..8 loop r.points[i] := r.points[i] + net[i]; end loop;
  r.result := jsonb_build_object('dice', to_jsonb(dice), 'net', to_jsonb(net), 'names', to_jsonb(r.names), 'bots', to_jsonb(r.bots), 'banker', case when r.banker > 0 then r.banker - 1 end);
  r.past := (select jsonb_agg(e order by n) from jsonb_array_elements(jsonb_build_array(jsonb_build_object('round', r.round, 'dice', to_jsonb(dice), 'banker', case when r.banker > 0 then r.names[r.banker] end,
    'net', (select coalesce(jsonb_agg(jsonb_build_object('name', r.names[j], 'net', net[j]) order by j), '[]') from generate_series(1, 8) j where j = r.banker or exists (select 1 from unnest(r.bets[(j - 1) * 6 + 1 : j * 6]) x where x > 0)))) || r.past) with ordinality as x(e, n) where n <= 30);
  r.status := 'between'; r.step := r.step + 1; r.due_at := null; r.ready := array_fill(false, '{8}'); r.next_at := clock_timestamp() + interval '14 seconds';
  return r;
end $$;

-- Clears a seat; what lay on the mat goes back, and a bank without an owner is kept by the app until the round is over.
create or replace function private.crab_clear(r private.crab_rooms, p_seat integer) returns private.crab_rooms
language plpgsql immutable set search_path = '' as $$
declare a integer;
begin
  r.tokens[p_seat] := null; r.names[p_seat] := ''; r.bots[p_seat] := false; r.away[p_seat] := false; r.lapses[p_seat] := 0; r.ready[p_seat] := false; r.points[p_seat] := 0; r.played[p_seat] := 0; r.since[p_seat] := 0;
  if r.status = 'playing' then
    for a in 1..6 loop r.bets[(p_seat - 1) * 6 + a] := 0; end loop;
    if r.banker = p_seat then r.banker := 0; end if;
  end if;
  return r;
end $$;

-- What a browser may ask --------------------------------------------------------------------------------------------------

create or replace function public.crab_create(p_token uuid, p_turn integer, p_most integer, p_bank integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms;
begin
  if p_token is null or not coalesce(p_turn between 10 and 120 and p_most between 5 and 1000 and p_bank between 0 and 2, false) then raise exception 'BAD_INPUT'; end if;
  delete from private.crab_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.crab_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.crab_rooms (id, turn_ms, most, bank, owner) values ('1' || private.new_id(), p_turn * 1000, p_most, p_bank, p_token) returning * into r;
  return private.crab_view(r, p_token);
end $$;
create or replace function public.crab_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.crab_rooms;
begin
  select * into r from private.crab_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.crab_view(r, p_token);
end $$;

-- Sits down, in an empty seat or in place of a machine, changes seats between rounds, or comes back from being away.
create or replace function public.crab_join(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms; i integer; want integer := p_seat + 1; called text := left(coalesce(p_name, ''), 24); pts integer := 0; n integer := 0; at_ integer;
begin
  if p_token is null or want not between 1 and 8 then raise exception 'BAD_INPUT'; end if;
  if not private.door_open(p_id, p_token) then raise exception 'ASK_FIRST'; end if;
  r := private.crab_locked(p_id); i := array_position(r.tokens, p_token); at_ := r.round;
  if i is not null and (want is null or want = i or r.status = 'playing') then
    if r.away[i] or r.lapses[i] > 0 then r.away[i] := false; r.lapses[i] := 0; r := private.crab_save(r); end if;
    return private.crab_view(r, p_token);
  end if;
  if want is null then
    select s into want from generate_series(1, 8) s where r.tokens[s] is null order by r.bots[s], s limit 1;
    if want is null then raise exception 'CRAB_FULL'; end if;
  elsif r.tokens[want] is not null then raise exception 'SEAT_TAKEN'; end if;
  if i is not null then called := r.names[i]; pts := r.points[i]; n := r.played[i]; at_ := r.since[i]; r := private.crab_clear(r, i); end if;
  r := private.crab_clear(r, want);
  r.tokens[want] := p_token; r.names[want] := called; r.points[want] := pts; r.played[want] := n; r.since[want] := at_;
  r := private.crab_save(r);
  perform private.door_yes(p_id, p_token);
  return private.crab_view(r, p_token);
end $$;

-- The host puts a machine in a seat or takes it out. It plays from the next round on.
create or replace function public.crab_bot(p_id text, p_token uuid, p_seat integer, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms; i integer := p_seat + 1;
begin
  perform private.host_check(p_id, p_token);
  if not coalesce(i between 1 and 8, false) or p_on is null then raise exception 'BAD_INPUT'; end if;
  r := private.crab_locked(p_id);
  if r.tokens[i] is not null then raise exception 'SEAT_TAKEN'; end if;
  if r.bots[i] <> p_on then
    r := private.crab_clear(r, i);
    if p_on then r.bots[i] := true; r.names[i] := (select 'Máy ' || n from generate_series(1, 8) n where 'Máy ' || n <> all (r.names) order by n limit 1); end if;
    r := private.crab_save(r);
  end if;
  return private.crab_view(r, p_token);
end $$;

create or replace function public.crab_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms;
begin
  perform private.host_check(p_id, p_token);
  r := private.crab_locked(p_id);
  if r.status <> 'playing' then
    r := private.crab_begin(r);
    if r.status <> 'playing' then raise exception 'BAD_INPUT'; end if;
    r := private.crab_save(r);
  end if;
  return private.crab_view(r, p_token);
end $$;
create or replace function public.crab_ready(p_id text, p_token uuid, p_round integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms := private.crab_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'between' and r.round = p_round then
    r.ready[me] := true; r.away[me] := false; r.lapses[me] := 0;
    if not exists (select 1 from generate_series(1, 8) i where r.tokens[i] is not null and not r.away[i] and not r.ready[i]) then r := private.crab_begin(r); end if;
    r := private.crab_save(r);
  end if;
  return private.crab_view(r, p_token);
end $$;

-- All six amounts at once, so that a repeated or late request does no harm. `p_done`: that is all, and it stays so.
create or replace function public.crab_bet(p_id text, p_token uuid, p_round integer, p_bets integer[], p_done boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms := private.crab_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end; a integer;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if p_done is null or coalesce(cardinality(p_bets), 0) <> 6 or array_ndims(p_bets) <> 1 or exists (select 1 from unnest(p_bets) b where b is null or b < 0 or b > r.most) or (select sum(b) from unnest(p_bets) b) > r.most then raise exception 'BAD_INPUT'; end if;
  if r.status <> 'playing' or r.round is distinct from p_round or r.banker = me or r.ready[me] or clock_timestamp() > r.due_at + interval '600 milliseconds' then return private.crab_view(r, p_token); end if;
  for a in 1..6 loop r.bets[(me - 1) * 6 + a] := p_bets[a]; end loop;
  r.ready[me] := p_done; r.away[me] := false; r.lapses[me] := 0;
  return private.crab_view(private.crab_save(r), p_token);
end $$;

-- Whoever has the bank may lift the bowl as soon as nobody is putting anything down any more.
create or replace function public.crab_open(p_id text, p_token uuid, p_round integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms := private.crab_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.round = p_round and r.banker = me and private.crab_laid(r) and clock_timestamp() > r.began_at + interval '2 seconds' then r.away[me] := false; r := private.crab_save(private.crab_lift(r)); end if;
  return private.crab_view(r, p_token);
end $$;

-- The server has no clock of its own: anybody seated may say that the time is up or the next round is due.
create or replace function public.crab_tick(p_id text, p_token uuid, p_step integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms := private.crab_locked(p_id);
begin
  if p_token is null or array_position(r.tokens, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.step is distinct from p_step then return private.crab_view(r, p_token); end if;
  if r.status = 'between' and r.next_at <= clock_timestamp() then r := private.crab_save(private.crab_begin(r));
  -- A moment more than the clock shows, for what is still on its way.
  elsif r.status = 'playing' and r.due_at + interval '600 milliseconds' <= clock_timestamp() then r := private.crab_save(private.crab_lift(r)); end if;
  return private.crab_view(r, p_token);
end $$;
create or replace function public.crab_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.crab_rooms := private.crab_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is not null then r := private.crab_save(private.crab_clear(r, i)); end if;
  return private.crab_view(r, p_token);
end $$;

-- The parts every room shares, now with this one ----------------------------------------------------------------------------

create or replace function private.kind(p_id text) returns text language sql immutable set search_path = '' as $$
  select case when length(p_id) = 8 then '' when length(p_id) = 9 then (array['crab_', 'uno_', 'wolf_', 'four_', 'poker_', 'horse_', 'binh_', 'ship_', 'land_'])[position(left(p_id, 1) in '123456789')] end
$$;
drop trigger if exists hosted on private.crab_rooms;
create trigger hosted before insert or update on private.crab_rooms for each row execute function private.hosted();

create or replace function public.host_set(p_id text, p_token uuid, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.kind(p_id); turn_ integer;
begin
  if kind is null or kind not in ('uno_', 'crab_') then return private.host_set_other(p_id, p_token, p_set); end if;
  perform private.host_check(p_id, p_token);
  turn_ := (p_set ->> 'turn')::integer;
  if not coalesce(turn_ between 10 and 120, false) then raise exception 'BAD_INPUT'; end if;
  if kind = 'uno_' then
    if not coalesce(jsonb_typeof(p_set -> 'stack') = 'boolean' and jsonb_typeof(p_set -> 'until') = 'boolean', false) then raise exception 'BAD_INPUT'; end if;
    update private.uno_rooms set setup = jsonb_build_object('turn_ms', turn_ * 1000, 'stack', p_set -> 'stack', 'until_', p_set -> 'until') where id = lower(p_id);
  else
    if not coalesce((p_set ->> 'most')::integer between 5 and 1000 and (p_set ->> 'bank')::integer between 0 and 2, false) then raise exception 'BAD_INPUT'; end if;
    update private.crab_rooms set setup = jsonb_build_object('turn_ms', turn_ * 1000, 'most', (p_set ->> 'most')::integer, 'bank', (p_set ->> 'bank')::integer) where id = lower(p_id);
  end if;
  return private.host_told(p_id, p_token);
end $$;

create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.kind(p_id); u private.uno_rooms; r private.crab_rooms; me integer; next jsonb;
begin
  if kind is null or kind not in ('uno_', 'crab_') then return private.say_other(p_id, p_token, p_code); end if;
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
  if kind = 'uno_' then u := private.uno_locked(p_id); else r := private.crab_locked(p_id); end if;
  me := case when p_token is not null then array_position(case when kind = 'uno_' then u.tokens else r.tokens end, p_token) end;
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  next := private.say(case when kind = 'uno_' then u.says else r.says end, (me - 1)::text, p_code);
  if kind = 'uno_' then
    if next is not null then u.says := next; u := private.uno_save(u); end if;
    return private.uno_view(u, p_token);
  end if;
  if next is not null then r.says := next; r := private.crab_save(r); end if;
  return private.crab_view(r, p_token);
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['crab_create(uuid, integer, integer, integer)', 'crab_state(text, uuid)', 'crab_join(text, uuid, text, integer)', 'crab_bot(text, uuid, integer, boolean)', 'crab_start(text, uuid)', 'crab_ready(text, uuid, integer)',
    'crab_bet(text, uuid, integer, integer[], boolean)', 'crab_open(text, uuid, integer)', 'crab_tick(text, uuid, integer)', 'crab_leave(text, uuid)', 'host_set(text, uuid, jsonb)', 'say(text, uuid, integer)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
