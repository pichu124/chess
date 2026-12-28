-- Rooms for up to four people playing Khai Hoang: settling an island, trading goods, racing for points.
-- The server rolls the dice, keeps every hand and the deck to itself, and plays for people who are away. Apply after 20270103000000_hosts.sql.
-- In here everything counts from 1: seats, tiles, corners, roads and goods (1 gỗ, 2 gạch, 3 lúa, 4 trâu, 5 đá). What the browsers get counts from 0.

-- The map, the same as in src/lib/land.ts, which these rows were made with; a test compares the two.
create table if not exists private.land_corners (id integer primary key, hexes integer[] not null, near integer[] not null, roads integer[] not null, port integer);
create table if not exists private.land_roads (id integer primary key, a integer not null, b integer not null);
alter table private.land_corners enable row level security;
alter table private.land_roads enable row level security;
insert into private.land_corners (id, hexes, near, roads, port) values
  (1, '{1}', '{4,5}', '{1,2}', null), (2, '{2}', '{5,6}', '{3,4}', 3), (3, '{3}', '{6,7}', '{5,6}', null),
  (4, '{1}', '{1,8}', '{1,7}', 2), (5, '{1,2}', '{1,2,9}', '{2,3,8}', 3), (6, '{2,3}', '{2,3,10}', '{4,5,9}', null),
  (7, '{3}', '{3,11}', '{6,10}', 4), (8, '{1,4}', '{4,12,13}', '{7,11,12}', 2), (9, '{1,2,5}', '{5,13,14}', '{8,13,14}', null),
  (10, '{2,3,6}', '{6,14,15}', '{9,15,16}', null), (11, '{3,7}', '{7,15,16}', '{10,17,18}', 4), (12, '{4}', '{8,17}', '{11,19}', null),
  (13, '{1,4,5}', '{8,9,18}', '{12,13,20}', null), (14, '{2,5,6}', '{9,10,19}', '{14,15,21}', null), (15, '{3,6,7}', '{10,11,20}', '{16,17,22}', null),
  (16, '{7}', '{11,21}', '{18,23}', null), (17, '{4,8}', '{12,22,23}', '{19,24,25}', 1), (18, '{4,5,9}', '{13,23,24}', '{20,26,27}', null),
  (19, '{5,6,10}', '{14,24,25}', '{21,28,29}', null), (20, '{6,7,11}', '{15,25,26}', '{22,30,31}', null), (21, '{7,12}', '{16,26,27}', '{23,32,33}', 5),
  (22, '{8}', '{17,28}', '{24,34}', 1), (23, '{4,8,9}', '{17,18,29}', '{25,26,35}', null), (24, '{5,9,10}', '{18,19,30}', '{27,28,36}', null),
  (25, '{6,10,11}', '{19,20,31}', '{29,30,37}', null), (26, '{7,11,12}', '{20,21,32}', '{31,32,38}', null), (27, '{12}', '{21,33}', '{33,39}', 5),
  (28, '{8}', '{22,34}', '{34,40}', null), (29, '{8,9,13}', '{23,34,35}', '{35,41,42}', null), (30, '{9,10,14}', '{24,35,36}', '{36,43,44}', null),
  (31, '{10,11,15}', '{25,36,37}', '{37,45,46}', null), (32, '{11,12,16}', '{26,37,38}', '{38,47,48}', null), (33, '{12}', '{27,38}', '{39,49}', null),
  (34, '{8,13}', '{28,29,39}', '{40,41,50}', null), (35, '{9,13,14}', '{29,30,40}', '{42,43,51}', null), (36, '{10,14,15}', '{30,31,41}', '{44,45,52}', null),
  (37, '{11,15,16}', '{31,32,42}', '{46,47,53}', null), (38, '{12,16}', '{32,33,43}', '{48,49,54}', 6), (39, '{13}', '{34,44}', '{50,55}', 9),
  (40, '{13,14,17}', '{35,44,45}', '{51,56,57}', null), (41, '{14,15,18}', '{36,45,46}', '{52,58,59}', null), (42, '{15,16,19}', '{37,46,47}', '{53,60,61}', null),
  (43, '{16}', '{38,47}', '{54,62}', 6), (44, '{13,17}', '{39,40,48}', '{55,56,63}', 9), (45, '{14,17,18}', '{40,41,49}', '{57,58,64}', null),
  (46, '{15,18,19}', '{41,42,50}', '{59,60,65}', null), (47, '{16,19}', '{42,43,51}', '{61,62,66}', null), (48, '{17}', '{44,52}', '{63,67}', null),
  (49, '{17,18}', '{45,52,53}', '{64,68,69}', 8), (50, '{18,19}', '{46,53,54}', '{65,70,71}', 7), (51, '{19}', '{47,54}', '{66,72}', null),
  (52, '{17}', '{48,49}', '{67,68}', 8), (53, '{18}', '{49,50}', '{69,70}', null), (54, '{19}', '{50,51}', '{71,72}', 7)
on conflict do nothing;
insert into private.land_roads (id, a, b) values
  (1, 1, 4), (2, 1, 5), (3, 2, 5), (4, 2, 6), (5, 3, 6), (6, 3, 7), (7, 4, 8), (8, 5, 9), (9, 6, 10), (10, 7, 11), (11, 8, 12), (12, 8, 13),
  (13, 9, 13), (14, 9, 14), (15, 10, 14), (16, 10, 15), (17, 11, 15), (18, 11, 16), (19, 12, 17), (20, 13, 18), (21, 14, 19), (22, 15, 20), (23, 16, 21), (24, 17, 22),
  (25, 17, 23), (26, 18, 23), (27, 18, 24), (28, 19, 24), (29, 19, 25), (30, 20, 25), (31, 20, 26), (32, 21, 26), (33, 21, 27), (34, 22, 28), (35, 23, 29), (36, 24, 30),
  (37, 25, 31), (38, 26, 32), (39, 27, 33), (40, 28, 34), (41, 29, 34), (42, 29, 35), (43, 30, 35), (44, 30, 36), (45, 31, 36), (46, 31, 37), (47, 32, 37), (48, 32, 38),
  (49, 33, 38), (50, 34, 39), (51, 35, 40), (52, 36, 41), (53, 37, 42), (54, 38, 43), (55, 39, 44), (56, 40, 44), (57, 40, 45), (58, 41, 45), (59, 41, 46), (60, 42, 46),
  (61, 42, 47), (62, 43, 47), (63, 44, 48), (64, 45, 49), (65, 46, 50), (66, 47, 51), (67, 48, 52), (68, 49, 52), (69, 49, 53), (70, 50, 53), (71, 50, 54), (72, 51, 54)
on conflict do nothing;

create table if not exists private.land_rooms (
  id text primary key,
  turn_ms integer not null,
  goal integer not null check (goal between 5 and 15),
  -- How the island is laid out: 1 fair, 2 any way at all, 3 the same for everybody's first game.
  board integer not null check (board between 1 and 3),
  -- Always four entries. While a game runs, a seat that plays and has no token is played by the machine.
  tokens uuid[] not null default '{null,null,null,null}',
  names text[] not null default '{"","","",""}',
  -- People who stopped answering: the machine plays for them until they are back.
  away boolean[] not null default '{f,f,f,f}',
  lapses integer[] not null default '{0,0,0,0}',
  wins integer[] not null default '{0,0,0,0}',
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  game integer not null default 0,
  plays boolean[] not null default '{f,f,f,f}',
  first integer not null default 1,
  -- What each tile yields, 0 for the dry land; its number; what each jetty trades, 0 for anything.
  tiles integer[] not null default '{}',
  chips integer[] not null default '{}',
  ports integer[] not null default '{}',
  robber integer,
  -- By corner: 0, the seat of a village, or the seat plus 10 of a town. By road: 0 or the seat.
  homes integer[] not null default array_fill(0, '{54}'),
  roads integer[] not null default array_fill(0, '{72}'),
  -- Five numbers for each seat: goods, and cards by kind (1 lính gác, 2 điểm thắng, 3 mở đường, 4 được mùa, 5 gom hàng).
  hands integer[] not null default array_fill(0, '{20}'),
  cards integer[] not null default array_fill(0, '{20}'),
  -- Cards the side to move bought this turn, which have to wait for the next.
  fresh integer[] not null default '{0,0,0,0,0}',
  deck integer[] not null default '{}',
  knights integer[] not null default '{0,0,0,0}',
  longest integer,
  army integer,
  phase text not null default 'home' check (phase in ('home', 'road', 'roll', 'drop', 'robber', 'main', 'roads')),
  side integer not null default 1,
  step integer not null default 0,
  -- The village just built, while its road is chosen.
  spot integer,
  dice integer[],
  rolled boolean not null default false,
  -- One card a turn.
  used boolean not null default false,
  -- Roads still to be built for nothing.
  free integer not null default 0,
  -- Goods to throw away after a seven.
  owes integer[] not null default '{0,0,0,0}',
  offer jsonb,
  offers integer not null default 0,
  turn_at timestamptz,
  winner integer,
  result jsonb,
  noted integer not null default 0,
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now(),
  owner uuid, owner_at timestamptz not null default now(), alone_at timestamptz, shut boolean not null default false, setup jsonb
);
create index if not exists land_rooms_created_at on private.land_rooms (created_at);
alter table private.land_rooms enable row level security;

-- The journal of the game being played. `secret` is for the seats in `who` only: which card was stolen or bought.
create table if not exists private.land_log (
  room text not null references private.land_rooms (id) on delete cascade,
  n integer not null,
  event jsonb not null,
  secret jsonb,
  who integer[] not null default '{}',
  primary key (room, n)
);
alter table private.land_log enable row level security;

-- Reads the map ---------------------------------------------------------------------------------------------------------

create or replace function private.land_pips(p_chip integer) returns integer language sql immutable set search_path = '' as $$ select case when p_chip = 0 then 0 else 6 - abs(7 - p_chip) end $$;
create or replace function private.land_worth(r private.land_rooms, p_corner integer) returns integer
language sql stable set search_path = '' as $$ select coalesce(sum(private.land_pips(r.chips[h])), 0)::integer from private.land_corners c, unnest(c.hexes) h where c.id = p_corner $$;

create or replace function private.land_can_home(r private.land_rooms, p_seat integer, p_corner integer, p_free boolean) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.land_corners c where c.id = p_corner and r.homes[c.id] = 0 and not exists (select 1 from unnest(c.near) n where r.homes[n] <> 0)
    and (p_free or exists (select 1 from unnest(c.roads) e where r.roads[e] = p_seat)))
$$;
-- A road goes on from one's own village or road, but not through somebody else's village.
create or replace function private.land_can_road(r private.land_rooms, p_seat integer, p_road integer) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.land_roads e join private.land_corners c on c.id in (e.a, e.b) where e.id = p_road and r.roads[e.id] = 0
    and case when r.phase = 'road' then c.id = r.spot else r.homes[c.id] % 10 = p_seat or (r.homes[c.id] = 0 and exists (select 1 from unnest(c.roads) o where r.roads[o] = p_seat)) end)
$$;

-- The longest way from this corner along one's own roads, each used once.
create or replace function private.land_walk(r private.land_rooms, p_seat integer, p_at integer, p_used integer[]) returns integer
language plpgsql stable set search_path = '' as $$
declare e record; best integer := 0;
begin
  if cardinality(p_used) > 0 and r.homes[p_at] <> 0 and r.homes[p_at] % 10 <> p_seat then return 0; end if;
  for e in select o.id, o.a + o.b - p_at as next from private.land_corners c, unnest(c.roads) x join private.land_roads o on o.id = x where c.id = p_at and r.roads[x] = p_seat and x <> all (p_used) loop
    best := greatest(best, 1 + private.land_walk(r, p_seat, e.next, p_used || e.id));
  end loop;
  return best;
end $$;
create or replace function private.land_road(r private.land_rooms, p_seat integer) returns integer
language sql stable set search_path = '' as $$
  select coalesce(max(private.land_walk(r, p_seat, c.id, '{}')), 0) from private.land_corners c where exists (select 1 from unnest(c.roads) x where r.roads[x] = p_seat)
$$;

create or replace function private.land_points(r private.land_rooms, p_seat integer, p_all boolean) returns integer
language sql immutable set search_path = '' as $$
  select (select coalesce(sum(case when h = p_seat then 1 when h = p_seat + 10 then 2 else 0 end), 0) from unnest(r.homes) h)::integer
    + case when r.longest = p_seat then 2 else 0 end + case when r.army = p_seat then 2 else 0 end + case when p_all then r.cards[(p_seat - 1) * 5 + 2] else 0 end
$$;
create or replace function private.land_held(p_all integer[], p_seat integer) returns integer
language sql immutable set search_path = '' as $$ select sum(x)::integer from unnest(p_all[(p_seat - 1) * 5 + 1 : p_seat * 5]) x $$;
create or replace function private.land_bank(r private.land_rooms) returns integer[]
language sql immutable set search_path = '' as $$ select array(select 19 - r.hands[g] - r.hands[5 + g] - r.hands[10 + g] - r.hands[15 + g] from generate_series(1, 5) g) $$;
create or replace function private.land_next(r private.land_rooms) returns integer
language sql immutable set search_path = '' as $$ select s from (select n, (r.side - 1 + n) % 4 + 1 as s from generate_series(1, 4) n) x where r.plays[s] order by n limit 1 $$;
create or replace function private.land_machine(r private.land_rooms, p_seat integer) returns boolean
language sql immutable set search_path = '' as $$ select r.plays[p_seat] and (r.tokens[p_seat] is null or r.away[p_seat]) $$;
-- Cards for one from the store: four, or less with a jetty.
create or replace function private.land_rates(r private.land_rooms, p_seat integer) returns integer[]
language sql stable set search_path = '' as $$
  with mine as (select distinct r.ports[c.port] as kind from private.land_corners c where c.port is not null and r.homes[c.id] % 10 = p_seat)
  select array(select case when g in (select kind from mine) then 2 when 0 in (select kind from mine) then 3 else 4 end from generate_series(1, 5) g)
$$;
-- How long the thing going on may take.
create or replace function private.land_limit(r private.land_rooms) returns integer
language sql immutable set search_path = '' as $$ select least(r.turn_ms, case r.phase when 'roll' then 30000 when 'drop' then 45000 when 'robber' then 45000 when 'roads' then 45000 else r.turn_ms end) $$;

-- What a browser gets ---------------------------------------------------------------------------------------------------

create or replace function private.land_events(p_room text, p_seat integer, p_before integer, p_count integer) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(event || jsonb_build_object('n', n) || case when p_seat = any (who) then secret else '{}' end order by n), '[]')
  from (select * from private.land_log where room = p_room and n < p_before order by n desc limit p_count) l
$$;
create or replace function private.land_view(r private.land_rooms, p_token uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare me integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  return jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'goal', r.goal, 'board', r.board, 'status', r.status, 'game', r.game, 'plays', to_jsonb(r.plays),
    'seats', (select jsonb_agg(case when r.tokens[i] is not null or (r.plays[i] and r.status <> 'waiting') then jsonb_build_object('name', r.names[i], 'bot', r.tokens[i] is null, 'away', r.away[i], 'lapses', r.lapses[i], 'wins', r.wins[i],
      'hand', private.land_held(r.hands, i), 'cards', private.land_held(r.cards, i), 'knights', r.knights[i], 'road', private.land_road(r, i), 'points', private.land_points(r, i, r.status = 'over')) end order by i) from generate_series(1, 4) i),
    'tiles', to_jsonb(r.tiles), 'chips', to_jsonb(r.chips), 'ports', to_jsonb(r.ports), 'robber', r.robber - 1, 'homes', to_jsonb(r.homes), 'roads', to_jsonb(r.roads))
  || jsonb_build_object(
    'hand', case when me is not null then to_jsonb(r.hands[me * 5 - 4 : me * 5]) end, 'cards', case when me is not null then to_jsonb(r.cards[me * 5 - 4 : me * 5]) end,
    'fresh', case when me = r.side then to_jsonb(r.fresh) when me is not null then to_jsonb('{0,0,0,0,0}'::integer[]) end,
    'bank', to_jsonb(private.land_bank(r)), 'deck', cardinality(r.deck), 'phase', r.phase, 'side', r.side - 1, 'step', r.step, 'spot', r.spot - 1, 'dice', to_jsonb(r.dice), 'rolled', r.rolled, 'used', r.used, 'free', r.free,
    'owes', to_jsonb(r.owes), 'longest', r.longest - 1, 'army', r.army - 1, 'offer', r.offer, 'winner', r.winner - 1, 'result', r.result,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end, 'limitMs', private.land_limit(r),
    'log', private.land_events(r.id, me, r.noted + 1, 40), 'noted', r.noted, 'seat', me - 1, 'says', private.heard(r.says), 'version', r.version)
  || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token);
end $$;

create or replace function private.land_save(r private.land_rooms) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
begin
  update private.land_rooms set (tokens, names, away, lapses, wins, status, game, plays, first, tiles, chips, ports, robber, homes, roads, hands, cards, fresh, deck, knights, longest, army, phase, side, step, spot, dice, rolled, used, free, owes, offer, offers, turn_at, winner, result, noted, says, version)
    = (r.tokens, r.names, r.away, r.lapses, r.wins, r.status, r.game, r.plays, r.first, r.tiles, r.chips, r.ports, r.robber, r.homes, r.roads, r.hands, r.cards, r.fresh, r.deck, r.knights, r.longest, r.army, r.phase, r.side, r.step, r.spot, r.dice, r.rolled, r.used, r.free, r.owes, r.offer, r.offers, r.turn_at, r.winner, r.result, r.noted, r.says, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;
create or replace function private.land_locked(p_id text) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.land_rooms;
begin
  select * into r from private.land_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;
create or replace function private.land_note(r private.land_rooms, p_seat integer, p_event jsonb, p_secret jsonb default null, p_who integer[] default '{}') returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r.noted := r.noted + 1;
  insert into private.land_log (room, n, event, secret, who) values (r.id, r.noted, p_event || jsonb_build_object('by', p_seat - 1), p_secret, p_who);
  return r;
end $$;

-- The rules -------------------------------------------------------------------------------------------------------------

-- Five counts from a browser, or an error.
create or replace function private.land_five(p jsonb) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare out_ integer[];
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) <> 5 or exists (select 1 from jsonb_array_elements(p) x where jsonb_typeof(x) <> 'number' or x::text !~ '^[0-9]{1,2}$') then raise exception 'BAD_INPUT'; end if;
  select array_agg(x::integer order by n) into out_ from jsonb_array_elements_text(p) with ordinality as t(x, n);
  return out_;
end $$;
create or replace function private.land_has(r private.land_rooms, p_seat integer, p_cost integer[]) returns boolean
language sql immutable set search_path = '' as $$ select not exists (select 1 from generate_series(1, 5) g where r.hands[(p_seat - 1) * 5 + g] < p_cost[g]) $$;
-- Gives goods from the store, or with -1 takes them back.
create or replace function private.land_give(r private.land_rooms, p_seat integer, p_goods integer[], p_sign integer) returns private.land_rooms
language plpgsql immutable set search_path = '' as $$
begin
  if p_sign < 0 and not private.land_has(r, p_seat, p_goods) then raise exception 'BAD_INPUT'; end if;
  for g in 1..5 loop r.hands[(p_seat - 1) * 5 + g] := r.hands[(p_seat - 1) * 5 + g] + p_sign * p_goods[g]; end loop;
  if exists (select 1 from unnest(private.land_bank(r)) b where b < 0) then raise exception 'BAD_INPUT'; end if;
  return r;
end $$;

-- Who has the longest road now. A tie leaves it where it is; if its holder was cut off and others tie, nobody has it.
create or replace function private.land_award(r private.land_rooms) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare lens integer[] := array(select case when r.plays[i] then private.land_road(r, i) else 0 end from generate_series(1, 4) i); top integer := (select max(x) from unnest(lens) x); was integer := r.longest;
begin
  if top < 5 then r.longest := null;
  elsif r.longest is null or lens[r.longest] < top then r.longest := case when cardinality(array_positions(lens, top)) = 1 then array_position(lens, top) end; end if;
  if r.longest is not null and r.longest is distinct from was then r := private.land_note(r, r.longest, '{"t":"longest"}'); end if;
  return r;
end $$;

-- Starts a turn, or what comes next in it.
create or replace function private.land_enter(r private.land_rooms, p_phase text) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$ begin r.phase := p_phase; r.turn_at := clock_timestamp(); return r; end $$;
create or replace function private.land_turn(r private.land_rooms, p_seat integer) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r.side := p_seat; r.rolled := false; r.used := false; r.free := 0; r.fresh := '{0,0,0,0,0}'; r.offer := null;
  return private.land_enter(r, 'roll');
end $$;

-- Throws away what a machine owes, from whatever it has most of; with p_all, also for people whose time is up.
create or replace function private.land_shed(r private.land_rooms, p_all boolean) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare gone integer[]; g integer;
begin
  for i in 1..4 loop
    continue when r.owes[i] = 0 or not (p_all or private.land_machine(r, i));
    gone := '{0,0,0,0,0}';
    for n in 1..r.owes[i] loop
      select x into g from generate_series(1, 5) x order by r.hands[(i - 1) * 5 + x] - gone[x] desc, random() limit 1;
      gone[g] := gone[g] + 1;
    end loop;
    r := private.land_give(r, i, gone, -1); r.owes[i] := 0;
    r := private.land_note(r, i, jsonb_build_object('t', 'drop', 'cards', gone));
  end loop;
  if r.phase = 'drop' and r.owes = '{0,0,0,0}' then r := private.land_enter(r, 'robber'); r.step := r.step + 1; end if;
  return r;
end $$;

create or replace function private.land_roll(r private.land_rooms) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare a integer := private.horse_die(); b integer := private.horse_die(); got integer[] := array_fill(0, '{20}'); bank integer[]; due integer; takers integer; i integer;
begin
  r.dice := array[a, b]; r.rolled := true;
  if a + b = 7 then
    r := private.land_note(r, r.side, jsonb_build_object('t', 'roll', 'dice', r.dice, 'got', '[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0]]'::jsonb));
    for s in 1..4 loop r.owes[s] := case when r.plays[s] and private.land_held(r.hands, s) > 7 then private.land_held(r.hands, s) / 2 else 0 end; end loop;
    return private.land_shed(private.land_enter(r, 'drop'), false);
  end if;
  select array_agg(coalesce(n, 0) order by s, g) into got from generate_series(1, 4) s cross join generate_series(1, 5) g left join (
    select r.homes[c.id] % 10 as seat, r.tiles[h] as good, sum(case when r.homes[c.id] > 10 then 2 else 1 end)::integer as n from private.land_corners c, unnest(c.hexes) h
    where r.homes[c.id] <> 0 and r.chips[h] = a + b and h <> r.robber group by 1, 2) x on x.seat = s and x.good = g;
  -- When the store runs short nobody gets any of it, unless only one person was to.
  bank := private.land_bank(r);
  for g in 1..5 loop
    due := got[g] + got[5 + g] + got[10 + g] + got[15 + g];
    continue when due <= bank[g];
    select count(*), min(s) into takers, i from generate_series(0, 3) s where got[s * 5 + g] > 0;
    for s in 0..3 loop got[s * 5 + g] := case when takers = 1 and s = i then bank[g] else 0 end; end loop;
  end loop;
  for n in 1..20 loop r.hands[n] := r.hands[n] + got[n]; end loop;
  r := private.land_note(r, r.side, jsonb_build_object('t', 'roll', 'dice', r.dice, 'got', (select jsonb_agg(to_jsonb(got[s * 5 + 1 : s * 5 + 5]) order by s) from generate_series(0, 3) s)));
  return private.land_enter(r, 'main');
end $$;

-- One thing done by the side to move. Whatever is not allowed raises an error, and then nothing is kept.
create or replace function private.land_do(r private.land_rooms, a jsonb) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare
  what text := a ->> 'do'; me integer := r.side; base integer := (r.side - 1) * 5; at_ integer; from_ integer; give integer[]; want integer[]; rate integer[]; good integer; kind integer; k integer; n integer; order_ integer[]; got integer[]; lost integer[];
begin
  if what in ('home', 'road', 'town', 'robber') then
    if coalesce(a ->> 'at', '') !~ '^[0-9]{1,2}$' then raise exception 'BAD_INPUT'; end if;
    at_ := (a ->> 'at')::integer + 1;
  end if;
  if what <> 'offer' then r.offer := null; end if;

  if what = 'home' and r.phase = 'home' then
    if not private.land_can_home(r, me, at_, true) then raise exception 'BAD_INPUT'; end if;
    r.homes[at_] := me; r.spot := at_;
    -- The second village brings its first harvest.
    if cardinality(array_positions(r.homes, me)) = 2 then
      select array_agg((select count(*) from private.land_corners c, unnest(c.hexes) h where c.id = at_ and r.tiles[h] = g)::integer order by g) into got from generate_series(1, 5) g;
      r := private.land_give(r, me, got, 1);
    end if;
    r := private.land_note(r, me, jsonb_build_object('t', 'home', 'at', at_ - 1) || case when got is null then '{}' else jsonb_build_object('got', got) end);
    r := private.land_enter(r, 'road');
  elsif what = 'road' and r.phase = 'road' then
    if not private.land_can_road(r, me, at_) then raise exception 'BAD_INPUT'; end if;
    r.roads[at_] := me; r.spot := null;
    r := private.land_note(r, me, jsonb_build_object('t', 'road', 'at', at_ - 1));
    -- Once around, then back again.
    select array_agg(s order by i) into order_ from (select i, (r.first - 1 + i) % 4 + 1 as s from generate_series(0, 3) i) x where r.plays[s];
    n := cardinality(order_); k := (select count(*) from unnest(r.homes) h where h <> 0);
    if k < 2 * n then r.side := case when k < n then order_[k + 1] else order_[2 * n - k] end; r := private.land_enter(r, 'home');
    else r := private.land_turn(r, r.first); end if;

  elsif what = 'roll' and r.phase = 'roll' then r := private.land_roll(r);

  elsif what = 'robber' and r.phase = 'robber' then
    if at_ not between 1 and 19 or at_ = r.robber then raise exception 'BAD_INPUT'; end if;
    if a -> 'from' is not null and jsonb_typeof(a -> 'from') = 'number' then from_ := (a ->> 'from')::integer + 1; end if;
    order_ := array(select distinct r.homes[c.id] % 10 from private.land_corners c where at_ = any (c.hexes) and r.homes[c.id] <> 0 and r.homes[c.id] % 10 <> me and private.land_held(r.hands, r.homes[c.id] % 10) > 0);
    if (from_ is null and cardinality(order_) > 0) or (from_ is not null and from_ <> all (order_)) then raise exception 'BAD_INPUT'; end if;
    r.robber := at_;
    if from_ is not null then
      -- Any card is as likely as the next, and nobody can work out which.
      select g into good from generate_series(1, 5) g, generate_series(1, r.hands[(from_ - 1) * 5 + g]) order by gen_random_uuid() limit 1;
      r.hands[(from_ - 1) * 5 + good] := r.hands[(from_ - 1) * 5 + good] - 1; r.hands[base + good] := r.hands[base + good] + 1;
    end if;
    r := private.land_note(r, me, jsonb_build_object('t', 'rob', 'at', at_ - 1, 'from', from_ - 1), jsonb_build_object('good', good - 1), case when from_ is null then '{}' else array[me, from_] end);
    r := private.land_enter(r, case when r.rolled then 'main' else 'roll' end);

  elsif what = 'road' and r.phase in ('main', 'roads') then
    if not private.land_can_road(r, me, at_) or cardinality(array_positions(r.roads, me)) >= 15 then raise exception 'BAD_INPUT'; end if;
    if r.phase = 'main' then r := private.land_give(r, me, '{1,1,0,0,0}', -1); else r.free := r.free - 1; end if;
    r.roads[at_] := me;
    r := private.land_award(private.land_note(r, me, jsonb_build_object('t', 'road', 'at', at_ - 1)));
    if r.phase = 'roads' and (r.free = 0 or cardinality(array_positions(r.roads, me)) >= 15 or not exists (select 1 from private.land_roads e where private.land_can_road(r, me, e.id))) then
      r.free := 0; r := private.land_enter(r, case when r.rolled then 'main' else 'roll' end);
    end if;
  elsif what = 'home' and r.phase = 'main' then
    if not private.land_can_home(r, me, at_, false) or cardinality(array_positions(r.homes, me)) >= 5 then raise exception 'BAD_INPUT'; end if;
    r := private.land_give(r, me, '{1,1,1,1,0}', -1); r.homes[at_] := me;
    -- It may have cut somebody's road in two.
    r := private.land_award(private.land_note(r, me, jsonb_build_object('t', 'home', 'at', at_ - 1)));
  elsif what = 'town' and r.phase = 'main' then
    if r.homes[at_] is distinct from me or cardinality(array_positions(r.homes, me + 10)) >= 4 then raise exception 'BAD_INPUT'; end if;
    r := private.land_give(r, me, '{0,0,2,0,3}', -1); r.homes[at_] := me + 10;
    r := private.land_note(r, me, jsonb_build_object('t', 'town', 'at', at_ - 1));

  elsif what = 'buy' and r.phase = 'main' then
    if cardinality(r.deck) = 0 then raise exception 'BAD_INPUT'; end if;
    r := private.land_give(r, me, '{0,0,1,1,1}', -1);
    kind := r.deck[1]; r.deck := r.deck[2:];
    r.cards[base + kind] := r.cards[base + kind] + 1; r.fresh[kind] := r.fresh[kind] + 1;
    r := private.land_note(r, me, '{"t":"buy"}', jsonb_build_object('card', kind - 1), array[me]);
  elsif what = 'card' and r.phase in ('roll', 'main') then
    if coalesce(a ->> 'card', '') !~ '^[0-4]$' then raise exception 'BAD_INPUT'; end if;
    kind := (a ->> 'card')::integer + 1;
    if r.used or kind = 2 or r.cards[base + kind] - r.fresh[kind] < 1 then raise exception 'BAD_INPUT'; end if;
    r.used := true; r.cards[base + kind] := r.cards[base + kind] - 1;
    if kind = 1 then
      r.knights[me] := r.knights[me] + 1;
      r := private.land_note(r, me, '{"t":"card","card":0}');
      if r.army is distinct from me and r.knights[me] >= 3 and (r.army is null or r.knights[me] > r.knights[r.army]) then r.army := me; r := private.land_note(r, me, '{"t":"army"}'); end if;
      r := private.land_enter(r, 'robber');
    elsif kind = 3 then
      if cardinality(array_positions(r.roads, me)) >= 15 or not exists (select 1 from private.land_roads e where private.land_can_road(r, me, e.id)) then raise exception 'BAD_INPUT'; end if;
      r.free := 2;
      r := private.land_enter(private.land_note(r, me, '{"t":"card","card":2}'), 'roads');
    elsif kind = 4 then
      got := private.land_five(a -> 'take');
      if (select sum(x) from unnest(got) x) <> least(2, (select sum(x) from unnest(private.land_bank(r)) x)) then raise exception 'BAD_INPUT'; end if;
      r := private.land_note(private.land_give(r, me, got, 1), me, jsonb_build_object('t', 'card', 'card', 3, 'got', got));
    else
      if coalesce(a ->> 'good', '') !~ '^[0-4]$' then raise exception 'BAD_INPUT'; end if;
      good := (a ->> 'good')::integer + 1;
      select array_agg(case when s = me then 0 else r.hands[(s - 1) * 5 + good] end order by s) into lost from generate_series(1, 4) s;
      for s in 1..4 loop if s <> me then r.hands[(s - 1) * 5 + good] := 0; end if; end loop;
      r.hands[base + good] := r.hands[base + good] + (select sum(x) from unnest(lost) x);
      r := private.land_note(r, me, jsonb_build_object('t', 'card', 'card', 4, 'good', good - 1, 'lost', lost));
    end if;

  elsif what in ('bank', 'offer') and r.phase = 'main' then
    give := private.land_five(a -> 'give'); want := private.land_five(a -> 'want');
    if (select sum(x) from unnest(give) x) = 0 or (select sum(x) from unnest(want) x) = 0 or exists (select 1 from generate_series(1, 5) g where give[g] > 0 and want[g] > 0) or not private.land_has(r, me, give) then raise exception 'BAD_INPUT'; end if;
    if what = 'bank' then
      rate := private.land_rates(r, me);
      if exists (select 1 from generate_series(1, 5) g where give[g] % rate[g] <> 0) or (select sum(give[g] / rate[g]) from generate_series(1, 5) g) <> (select sum(x) from unnest(want) x) then raise exception 'BAD_INPUT'; end if;
      r := private.land_note(private.land_give(private.land_give(r, me, give, -1), me, want, 1), me, jsonb_build_object('t', 'bank', 'give', give, 'want', want));
    else
      r.offers := r.offers + 1;
      -- A machine never trades; everybody else has yet to say.
      r.offer := jsonb_build_object('n', r.offers, 'give', give, 'want', want, 'answers', (select jsonb_agg(case when s = me or not r.plays[s] or private.land_machine(r, s) then to_jsonb(false) else 'null' end order by s) from generate_series(1, 4) s));
    end if;
  elsif what = 'withdraw' and r.phase = 'main' then null;
  elsif what = 'end' and r.phase = 'main' then
    r := private.land_turn(private.land_note(r, me, '{"t":"end"}'), private.land_next(r));
  else raise exception 'BAD_INPUT'; end if;

  r.step := r.step + 1;
  return private.land_check(r);
end $$;

-- Whoever has enough points on their own turn has won.
create or replace function private.land_check(r private.land_rooms) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
begin
  if r.status = 'playing' and r.phase not in ('home', 'road') and private.land_points(r, r.side, true) >= r.goal then
    r.status := 'over'; r.winner := r.side; r.turn_at := null; r.offer := null; r.owes := '{0,0,0,0}'; r.wins[r.side] := r.wins[r.side] + 1;
    r.result := jsonb_build_object('names', to_jsonb(r.names), 'points', (select jsonb_agg(case when r.plays[s] then private.land_points(r, s, true) else 0 end order by s) from generate_series(1, 4) s),
      'secret', (select jsonb_agg(r.cards[s * 5 - 3] order by s) from generate_series(1, 4) s));
  end if;
  return r;
end $$;

-- The trade itself, once somebody who said yes is chosen.
create or replace function private.land_deal(r private.land_rooms, p_with integer) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare give integer[] := private.land_five(r.offer -> 'give'); want integer[] := private.land_five(r.offer -> 'want');
begin
  if p_with is null or p_with not between 1 and 4 or r.offer -> 'answers' -> (p_with - 1) <> 'true' then raise exception 'BAD_INPUT'; end if;
  r := private.land_give(private.land_give(r, r.side, give, -1), p_with, want, -1);
  r := private.land_give(private.land_give(r, r.side, want, 1), p_with, give, 1);
  r.offer := null; r.step := r.step + 1;
  return private.land_note(r, r.side, jsonb_build_object('t', 'deal', 'with', p_with - 1, 'give', give, 'want', want));
end $$;

-- What the machine does next: enough to keep a game going when somebody has left, not enough to win many.
-- For a person whose time is up (p_brief) it finishes only what has to be finished.
create or replace function private.land_auto(r private.land_rooms, p_brief boolean) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare me integer := r.side; x integer; victim integer; give integer; want integer; rate integer[]; need integer[]; bank integer[];
begin
  if r.phase = 'home' then
    select c.id into x from private.land_corners c where private.land_can_home(r, me, c.id, true) order by private.land_worth(r, c.id) + (select count(distinct r.tiles[h]) from unnest(c.hexes) h) desc, random() limit 1;
    return private.land_do(r, jsonb_build_object('do', 'home', 'at', x - 1));
  elsif r.phase in ('road', 'roads') then
    -- Towards the best land still free.
    select e.id into x from private.land_roads e where private.land_can_road(r, me, e.id)
      order by (select max(case when private.land_can_home(r, me, c.id, true) then 20 + private.land_worth(r, c.id) else private.land_worth(r, c.id) end) from private.land_corners o, unnest(o.near) y join private.land_corners c on c.id = y where o.id in (e.a, e.b) and r.homes[o.id] = 0) desc nulls last, random() limit 1;
    return private.land_do(r, jsonb_build_object('do', 'road', 'at', x - 1));
  elsif r.phase = 'roll' then return private.land_do(r, '{"do":"roll"}');
  elsif r.phase = 'robber' then
    select h into x from generate_series(1, 19) h where h <> r.robber
      order by (select coalesce(sum(case when r.homes[c.id] = 0 then 0 when r.homes[c.id] % 10 = me then -9 else 1 + private.land_points(r, r.homes[c.id] % 10, false) end), 0) from private.land_corners c where h = any (c.hexes)) * private.land_pips(r.chips[h]) desc, random() limit 1;
    select r.homes[c.id] % 10 into victim from private.land_corners c where x = any (c.hexes) and r.homes[c.id] <> 0 and r.homes[c.id] % 10 <> me and private.land_held(r.hands, r.homes[c.id] % 10) > 0 order by random() limit 1;
    return private.land_do(r, jsonb_build_object('do', 'robber', 'at', x - 1, 'from', victim - 1));
  end if;
  if not p_brief then
    if private.land_has(r, me, '{0,0,2,0,3}') and cardinality(array_positions(r.homes, me + 10)) < 4 then
      select c.id into x from private.land_corners c where r.homes[c.id] = me order by private.land_worth(r, c.id) desc limit 1;
      if x is not null then return private.land_do(r, jsonb_build_object('do', 'town', 'at', x - 1)); end if;
    end if;
    select c.id into x from private.land_corners c where private.land_can_home(r, me, c.id, false) order by private.land_worth(r, c.id) desc limit 1;
    if x is not null and private.land_has(r, me, '{1,1,1,1,0}') and cardinality(array_positions(r.homes, me)) < 5 then return private.land_do(r, jsonb_build_object('do', 'home', 'at', x - 1)); end if;
    if x is null and private.land_has(r, me, '{1,1,0,0,0}') and cardinality(array_positions(r.roads, me)) < 15 then
      select e.id into x from private.land_roads e where private.land_can_road(r, me, e.id)
        order by (select max(case when private.land_can_home(r, me, c.id, true) then private.land_worth(r, c.id) else 0 end) from private.land_corners c where c.id in (e.a, e.b)) desc, random() limit 1;
      if x is not null then return private.land_do(r, jsonb_build_object('do', 'road', 'at', x - 1)); end if;
      x := null;
    end if;
    if private.land_has(r, me, '{0,0,1,1,1}') and cardinality(r.deck) > 0 and private.land_held(r.hands, me) > 5 then return private.land_do(r, '{"do":"buy"}'); end if;
    -- Swaps what it has plenty of for what the next village lacks, or the next town when there is no room for one.
    rate := private.land_rates(r, me); bank := private.land_bank(r); need := case when x is null and cardinality(array_positions(r.homes, me)) > 0 then '{1,1,2,0,3}' else '{1,1,1,1,0}' end::integer[];
    select g into want from generate_series(1, 5) g where bank[g] > 0 and r.hands[(me - 1) * 5 + g] < need[g] order by random() limit 1;
    select g into give from generate_series(1, 5) g where g <> want and r.hands[(me - 1) * 5 + g] >= rate[g] + need[g] order by random() limit 1;
    if give is not null and want is not null then
      return private.land_do(r, jsonb_build_object('do', 'bank', 'give', array(select case when g = give then rate[g] else 0 end from generate_series(1, 5) g), 'want', array(select case when g = want then 1 else 0 end from generate_series(1, 5) g)));
    end if;
  end if;
  return private.land_do(r, '{"do":"end"}');
end $$;

-- A new island ------------------------------------------------------------------------------------------------------------

create or replace function private.land_lay(r private.land_rooms, p_board integer) returns private.land_rooms
language plpgsql volatile set search_path = '' as $$
declare list integer[]; n integer; tries integer := 0;
begin
  if p_board = 3 then
    r.tiles := '{2,4,1,3,5,3,1,1,4,0,2,4,3,5,3,5,1,4,2}'; r.chips := '{9,6,3,10,3,11,5,8,11,0,9,4,5,2,12,8,6,10,4}'; r.ports := '{0,3,0,5,0,1,4,0,2}';
  else
    loop
      r.tiles := array(select t from unnest('{0,1,1,1,1,2,2,2,3,3,3,3,4,4,4,4,5,5,5}'::integer[]) t order by gen_random_uuid());
      list := array(select t from unnest('{2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12}'::integer[]) t order by gen_random_uuid());
      n := 0; r.chips := '{}';
      foreach n in array r.tiles loop
        if n = 0 then r.chips := r.chips || 0; else r.chips := r.chips || list[1]; list := list[2:]; end if;
      end loop;
      tries := tries + 1;
      -- Fair: no two of the best numbers side by side, and no number next to itself.
      exit when p_board = 2 or tries >= 400 or not exists (select 1 from private.land_corners c, unnest(c.hexes) a, unnest(c.hexes) b where a < b and ((r.chips[a] in (6, 8) and r.chips[b] in (6, 8)) or r.chips[a] = r.chips[b]));
    end loop;
    r.ports := array(select t from unnest('{0,0,0,0,1,2,3,4,5}'::integer[]) t order by gen_random_uuid());
  end if;
  r.robber := array_position(r.tiles, 0);
  return r;
end $$;

-- What the browsers may call ------------------------------------------------------------------------------------------------

create or replace function public.land_create(p_token uuid, p_turn integer, p_goal integer, p_board integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms;
begin
  if p_token is null or not coalesce(p_turn between 30 and 300 and p_goal between 5 and 15 and p_board between 1 and 3, false) then raise exception 'BAD_INPUT'; end if;
  delete from private.land_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.land_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  -- An island to look at while people come in; the game gets a new one.
  r.id := '9' || private.new_id();
  r := private.land_lay(r, p_board);
  insert into private.land_rooms (id, turn_ms, goal, board, tiles, chips, ports, robber, owner) values (r.id, p_turn * 1000, p_goal, p_board, r.tiles, r.chips, r.ports, r.robber, p_token) returning * into r;
  return private.land_view(r, p_token);
end $$;

create or replace function public.land_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.land_rooms;
begin
  select * into r from private.land_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.land_view(r, p_token);
end $$;

-- Forty events before `p_before`, oldest first.
create or replace function public.land_past(p_id text, p_token uuid, p_before integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.land_events(id, case when p_token is not null then array_position(tokens, p_token) end, p_before, 40) from private.land_rooms where id = lower(p_id) and not shut
$$;

-- Sits down, or changes seats before a game. During a game people may only take over from a machine.
-- Without a seat: the first free one, or for somebody already here, back to playing for themselves.
create or replace function public.land_join(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms := private.land_locked(p_id); i integer := array_position(r.tokens, p_token); want integer := p_seat + 1; called text := left(coalesce(p_name, ''), 24);
begin
  if p_token is null or want not between 1 and 4 then raise exception 'BAD_INPUT'; end if;
  if i is not null and (want is null or want = i or r.status <> 'waiting') then
    if r.away[i] then r.away[i] := false; r.lapses[i] := 0; r := private.land_save(r); end if;
    return private.land_view(r, p_token);
  end if;
  if want is null then
    select s into want from generate_series(1, 4) s where r.tokens[s] is null and (r.status <> 'playing' or r.plays[s]) order by s limit 1;
    if want is null then raise exception 'FOUR_FULL'; end if;
  elsif r.tokens[want] is not null or (r.status = 'playing' and not r.plays[want]) then raise exception 'SEAT_TAKEN'; end if;
  if i is not null then called := r.names[i]; r.tokens[i] := null; r.names[i] := ''; end if;
  r.tokens[want] := p_token; r.names[want] := called; r.away[want] := false; r.lapses[want] := 0; r.wins[want] := 0;
  return private.land_view(private.land_save(r), p_token);
end $$;

create or replace function public.land_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms;
begin
  perform private.host_check(p_id, p_token);
  r := private.land_locked(p_id);
  if r.status <> 'playing' then
    r.plays := array(select r.tokens[i] is not null from generate_series(1, 4) i order by i);
    if cardinality(array_positions(r.plays, true)) < 2 then raise exception 'BAD_INPUT'; end if;
    delete from private.land_log where room = r.id;
    -- The first game is played on the island everybody has been looking at, unless the way it is laid out was changed since.
    if r.game > 0 or r.setup is not null then r := private.land_lay(r, coalesce((r.setup ->> 'board')::integer, r.board)); end if;
    r.game := r.game + 1; r.status := 'playing'; r.noted := 0; r.winner := null; r.result := null; r.offer := null; r.offers := 0;
    r.homes := array_fill(0, '{54}'); r.roads := array_fill(0, '{72}'); r.hands := array_fill(0, '{20}'); r.cards := array_fill(0, '{20}'); r.fresh := '{0,0,0,0,0}'; r.knights := '{0,0,0,0}'; r.owes := '{0,0,0,0}';
    r.deck := array(select k from (select 1 as k from generate_series(1, 14) union all select 2 from generate_series(1, 5) union all select k from generate_series(3, 5) k, generate_series(1, 2)) d order by gen_random_uuid());
    r.longest := null; r.army := null; r.spot := null; r.dice := null; r.rolled := false; r.used := false; r.free := 0; r.away := '{f,f,f,f}'; r.lapses := '{0,0,0,0}';
    select i into r.first from generate_series(1, 4) i where r.plays[i] order by gen_random_uuid() limit 1;
    r.side := r.first; r.step := r.step + 1;
    r := private.land_save(private.land_enter(r, 'home'));
  end if;
  return private.land_view(r, p_token);
end $$;

-- Everything a player does. `p_step` is what they saw, so a stale or repeated request changes nothing.
-- Answering an offer and throwing goods away happen at the same time as others do so, and go by the offer and by what is owed instead.
create or replace function public.land_act(p_id text, p_token uuid, p_step integer, p_act jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms := private.land_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end; what text := p_act ->> 'do'; cards integer[];
begin
  if me is null or not r.plays[me] then raise exception 'NOT_A_PLAYER'; end if;
  if what is null then raise exception 'BAD_INPUT'; end if;
  if r.status <> 'playing' then return private.land_view(r, p_token); end if;
  if what = 'answer' then
    if r.offer is null or me = r.side or (r.offer ->> 'n') is distinct from (p_act ->> 'n') then return private.land_view(r, p_token); end if;
    if coalesce(jsonb_typeof(p_act -> 'yes'), '') <> 'boolean' or ((p_act -> 'yes') = 'true' and not private.land_has(r, me, private.land_five(r.offer -> 'want'))) then raise exception 'BAD_INPUT'; end if;
    r.offer := jsonb_set(r.offer, array['answers', (me - 1)::text], p_act -> 'yes');
  elsif what = 'drop' then
    if r.phase <> 'drop' or r.owes[me] = 0 then return private.land_view(r, p_token); end if;
    cards := private.land_five(p_act -> 'cards');
    if (select sum(x) from unnest(cards) x) <> r.owes[me] then raise exception 'BAD_INPUT'; end if;
    r := private.land_give(r, me, cards, -1); r.owes[me] := 0;
    r := private.land_shed(private.land_note(r, me, jsonb_build_object('t', 'drop', 'cards', cards)), false);
  elsif r.side = me and r.step = p_step then
    if what = 'deal' then
      if r.phase <> 'main' or r.offer is null or coalesce(p_act ->> 'with', '') !~ '^[0-3]$' then raise exception 'BAD_INPUT'; end if;
      r := private.land_deal(r, (p_act ->> 'with')::integer + 1);
    else r := private.land_do(r, p_act); end if;
  else return private.land_view(r, p_token); end if;
  r.away[me] := false; r.lapses[me] := 0;
  return private.land_view(private.land_save(r), p_token);
end $$;

-- The server has no clock of its own: anybody seated may say that a machine is to move or that somebody's time is up.
-- Out of time once, the app finishes that part; twice in a row, the machine plays for them until they are back.
create or replace function public.land_tick(p_id text, p_token uuid, p_step integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms := private.land_locked(p_id); machine boolean; passed interval := clock_timestamp() - r.turn_at;
begin
  if p_token is null or array_position(r.tokens, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.step = p_step then
    machine := r.phase <> 'drop' and private.land_machine(r, r.side);
    if passed < (case when machine then 700 else private.land_limit(r) end) * interval '1 millisecond' then return private.land_view(r, p_token); end if;
    if not machine then
      for i in 1..4 loop if (case when r.phase = 'drop' then r.owes[i] > 0 else i = r.side end) then r.lapses[i] := r.lapses[i] + 1; r.away[i] := r.lapses[i] > 1; end if; end loop;
    end if;
    if r.phase = 'drop' then r := private.land_shed(r, true); else r := private.land_auto(r, not machine); end if;
    -- Each thing a machine does is shown for a moment before the next.
    if r.turn_at is not null then r.turn_at := case when machine and private.land_machine(r, r.side) then clock_timestamp() else r.turn_at end; end if;
    r := private.land_save(r);
  end if;
  return private.land_view(r, p_token);
end $$;

-- Leaving a running game leaves the island to the machine; anybody may take over from it.
create or replace function public.land_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms := private.land_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is not null then
    r.tokens[i] := null; r.names[i] := ''; r.away[i] := false; r.lapses[i] := 0; r.wins[i] := 0;
    if r.status = 'playing' and r.plays[i] then
      if r.offer is not null and i <> r.side then r.offer := jsonb_set(r.offer, array['answers', (i - 1)::text], 'false'); end if;
      if r.side = i then r.offer := null; r.step := r.step + 1; end if;
      r := private.land_shed(r, false);
    end if;
    r := private.land_save(r);
  end if;
  return private.land_view(r, p_token);
end $$;

-- The parts every room shares, now with this one --------------------------------------------------------------------------

create or replace function private.kind(p_id text) returns text language sql immutable set search_path = '' as $$
  select case when length(p_id) = 8 then '' when length(p_id) = 9 then (array['four_', 'poker_', 'horse_', 'binh_', 'ship_', 'land_'])[position(left(p_id, 1) in '456789')] end
$$;
drop trigger if exists hosted on private.land_rooms;
create trigger hosted before insert or update on private.land_rooms for each row execute function private.hosted();

alter function public.host_set(text, uuid, jsonb) set schema private;
create or replace function public.host_set(p_id text, p_token uuid, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms; turn_ integer; goal_ integer; board_ integer;
begin
  if private.kind(p_id) is distinct from 'land_' then return private.host_set(p_id, p_token, p_set); end if;
  perform private.host_check(p_id, p_token);
  turn_ := (p_set ->> 'turn')::integer; goal_ := (p_set ->> 'goal')::integer; board_ := (p_set ->> 'board')::integer;
  if not coalesce(turn_ between 30 and 300 and goal_ between 5 and 15 and board_ between 1 and 3, false) then raise exception 'BAD_INPUT'; end if;
  r := private.land_locked(p_id);
  -- Nobody has settled yet, so the island people are looking at changes at once.
  if r.status = 'waiting' and r.board <> board_ then r := private.land_save(private.land_lay(r, board_)); end if;
  update private.land_rooms set setup = jsonb_build_object('turn_ms', turn_ * 1000, 'goal', goal_, 'board', board_) where id = r.id;
  return private.host_told(p_id, p_token);
end $$;

alter function public.say(text, uuid, integer) set schema private;
create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms; me integer; next jsonb;
begin
  if private.kind(p_id) is distinct from 'land_' then return private.say(p_id, p_token, p_code); end if;
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
  r := private.land_locked(p_id); me := case when p_token is not null then array_position(r.tokens, p_token) end;
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  next := private.say(r.says, (me - 1)::text, p_code);
  if next is not null then r.says := next; r := private.land_save(r); end if;
  return private.land_view(r, p_token);
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['land_create(uuid, integer, integer, integer)', 'land_state(text, uuid)', 'land_past(text, uuid, integer)', 'land_join(text, uuid, text, integer)', 'land_start(text, uuid)',
    'land_act(text, uuid, integer, jsonb)', 'land_tick(text, uuid, integer)', 'land_leave(text, uuid)', 'host_set(text, uuid, jsonb)', 'say(text, uuid, integer)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
