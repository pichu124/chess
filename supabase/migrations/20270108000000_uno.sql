-- Rooms for Lá Cuối, a game of matching colours and numbers for two to eight, people or machines. The server deals and knows
-- the rules, so nobody sees another hand. Apply after 20270107000000_doors.sql.
-- Seats count from 1 in here and from 0 in what the browser gets. A card is a number from 0 to 215: its kind is the rest after
-- dividing by 54, and the same kind comes in up to four copies. Kinds 0 to 51 are colour * 13 + face, with the colours red,
-- yellow, green, blue and the faces 0 to 9, 10 skip, 11 turn around, 12 draw two; 52 is choose a colour, 53 the same and draw four.
create table if not exists private.uno_rooms (
  id text primary key,
  turn_ms integer not null,
  -- Whether a draw card may be answered with another one, so that the next person draws for both.
  stack boolean not null,
  -- Whether one draws until there is something to play, not just one card.
  until_ boolean not null,
  tokens uuid[] not null default array_fill(null::uuid, '{8}'),
  names text[] not null default array_fill(''::text, '{8}'),
  bots boolean[] not null default array_fill(false, '{8}'),
  -- Out of time twice: the server draws for them until they are back, and they are not dealt in again.
  away boolean[] not null default array_fill(false, '{8}'),
  lapses integer[] not null default array_fill(0, '{8}'),
  ready boolean[] not null default array_fill(false, '{8}'),
  points integer[] not null default array_fill(0, '{8}'),
  wins integer[] not null default array_fill(0, '{8}'),
  -- Who was dealt in.
  ins boolean[] not null default array_fill(false, '{8}'),
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'between')),
  hand integer not null default 0,
  step integer not null default 0,
  starter integer not null default 0,
  turn integer not null default 0,
  dir integer not null default 1,
  -- Cards by seat, in the order they came: an array of eight arrays.
  hands jsonb not null default '[[],[],[],[],[],[],[],[]]',
  -- The next card to draw is the first; the card on top of the pile is the last.
  deck integer[] not null default '{}',
  pile integer[] not null default '{}',
  colour integer not null default 0,
  -- Cards the one to move has to draw, unless they pass them on.
  due integer not null default 0,
  -- Drawn just now and playable: this card or nothing.
  drawn integer,
  -- Said that they have one card left.
  called boolean[] not null default array_fill(false, '{8}'),
  -- Has one card left and has not said so, since when.
  naked integer not null default 0,
  naked_at timestamptz,
  turn_at timestamptz,
  next_at timestamptz,
  -- What happened in this hand, the last forty: [{n, t, seat, ...}].
  log jsonb not null default '[]',
  result jsonb,
  past jsonb not null default '[]',
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now(),
  owner uuid, owner_at timestamptz not null default now(), alone_at timestamptz, shut boolean not null default false, setup jsonb,
  door boolean not null default false, hush boolean not null default false
);
create index if not exists uno_rooms_created_at on private.uno_rooms (created_at);
alter table private.uno_rooms enable row level security;

create or replace function private.uno_hand(r private.uno_rooms, p_seat integer) returns integer[]
language sql immutable set search_path = '' as $$ select array(select c::integer from jsonb_array_elements_text(r.hands -> (p_seat - 1)) with ordinality as x(c, n) order by n) $$;

create or replace function private.uno_view(r private.uno_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'stack', r.stack, 'until', r.until_, 'status', r.status, 'hand', r.hand, 'step', r.step,
    'seats', (select jsonb_agg(case when r.tokens[i] is not null or r.bots[i] then jsonb_build_object('name', r.names[i], 'bot', r.bots[i], 'away', r.away[i], 'ready', r.ready[i], 'points', r.points[i], 'wins', r.wins[i],
      'in', r.ins[i], 'count', jsonb_array_length(r.hands -> (i - 1)), 'called', r.called[i]) end order by i) from generate_series(1, 8) i),
    'seat', me - 1, 'lapses', r.lapses[me],
    -- One's own cards only.
    'cards', case when r.status = 'playing' and r.ins[me] then r.hands -> (me - 1) end,
    'drawn', case when r.status = 'playing' and r.turn = me then r.drawn end,
    'chose', r.drawn is not null,
    'top', r.pile[cardinality(r.pile)], 'under', to_jsonb(r.pile[greatest(1, cardinality(r.pile) - 3) : cardinality(r.pile) - 1]), 'deck', cardinality(r.deck),
    'colour', r.colour, 'due', r.due, 'turn', case when r.status = 'playing' then r.turn - 1 end, 'dir', r.dir,
    'naked', case when r.naked > 0 then r.naked - 1 end, 'nakedMs', case when r.naked > 0 then floor(extract(epoch from clock_timestamp() - r.naked_at) * 1000)::integer end,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    'nextMs', case when r.next_at is not null then greatest(0, ceil(extract(epoch from r.next_at - clock_timestamp()) * 1000))::bigint end,
    'log', r.log, 'result', r.result, 'past', r.past, 'says', private.heard(r.says), 'version', r.version)
    || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token) || private.door(r.id, r.door, r.hush, p_token)
  from (select case when p_token is not null then array_position(r.tokens, p_token) end as me) m
$$;

-- Saves, and first settles when the next hand is due: as soon as two are there for it, one of them a person.
create or replace function private.uno_save(r private.uno_rooms) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
begin
  if r.status = 'between' then
    if (select count(*) from generate_series(1, 8) i where r.bots[i] or (r.tokens[i] is not null and not r.away[i])) < 2
      or not exists (select 1 from generate_series(1, 8) i where r.tokens[i] is not null and not r.away[i]) then r.next_at := null;
    elsif r.next_at is null then r.next_at := clock_timestamp() + interval '4 seconds'; end if;
  end if;
  update private.uno_rooms set (tokens, names, bots, away, lapses, ready, points, wins, ins, status, hand, step, starter, turn, dir, hands, deck, pile, colour, due, drawn, called, naked, naked_at, turn_at, next_at, log, result, past, says, version)
    = (r.tokens, r.names, r.bots, r.away, r.lapses, r.ready, r.points, r.wins, r.ins, r.status, r.hand, r.step, r.starter, r.turn, r.dir, r.hands, r.deck, r.pile, r.colour, r.due, r.drawn, r.called, r.naked, r.naked_at, r.turn_at, r.next_at, r.log, r.result, r.past, r.says, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;
create or replace function private.uno_locked(p_id text) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.uno_rooms;
begin
  select * into r from private.uno_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

-- The rules ---------------------------------------------------------------------------------------------------------------

create or replace function private.uno_note(r private.uno_rooms, p_event jsonb) returns private.uno_rooms
language plpgsql immutable set search_path = '' as $$
declare n integer := coalesce((r.log -> -1 ->> 'n')::integer, 0) + 1;
begin
  r.log := r.log || jsonb_build_array(p_event || jsonb_build_object('n', n));
  if jsonb_array_length(r.log) > 40 then r.log := r.log - 0; end if;
  return r;
end $$;
-- The seat `p_far` places on from there, among those playing.
create or replace function private.uno_next(r private.uno_rooms, p_seat integer, p_far integer default 1) returns integer
language plpgsql immutable set search_path = '' as $$
declare s integer := p_seat; k integer := 0; n integer := 0;
begin
  while k < p_far and n < 40 loop
    s := (s - 1 + r.dir + 8) % 8 + 1; n := n + 1;
    if r.ins[s] then k := k + 1; end if;
  end loop;
  return s;
end $$;
create or replace function private.uno_can(r private.uno_rooms, p_card integer) returns boolean
language plpgsql immutable set search_path = '' as $$
declare k integer := p_card % 54; t integer := r.pile[cardinality(r.pile)] % 54;
begin
  -- Draw cards waiting to be taken: only another draw card, and on a draw four only a draw four.
  if r.due > 0 then return r.stack and (k = 53 or (k < 52 and k % 13 = 12 and t <> 53)); end if;
  return k >= 52 or k / 13 = r.colour or (t < 52 and k % 13 = t % 13);
end $$;
create or replace function private.uno_draw(r private.uno_rooms, p_seat integer, p_count integer) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare i integer; top integer;
begin
  for i in 1..p_count loop
    if cardinality(r.deck) = 0 then
      top := r.pile[cardinality(r.pile)];
      -- random() can be guessed from earlier values; this source cannot.
      r.deck := array(select c from unnest(r.pile[1 : cardinality(r.pile) - 1]) c order by gen_random_uuid()); r.pile := array[top];
    end if;
    -- Everything is in somebody's hand.
    exit when cardinality(r.deck) = 0;
    r.hands := jsonb_set(r.hands, array[(p_seat - 1)::text], (r.hands -> (p_seat - 1)) || to_jsonb(r.deck[1])); r.deck := r.deck[2:];
  end loop;
  r.called[p_seat] := false;
  if r.naked = p_seat then r.naked := 0; end if;
  return r;
end $$;
create or replace function private.uno_turn(r private.uno_rooms, p_seat integer) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r.turn := p_seat; r.drawn := null; r.step := r.step + 1; r.turn_at := clock_timestamp();
  return r;
end $$;

-- What is left in the other hands goes to whoever has none.
create or replace function private.uno_over(r private.uno_rooms, p_seat integer) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare won integer; had integer[]; i integer;
begin
  select array_agg((select coalesce(sum(case when c::integer % 54 >= 52 then 50 when c::integer % 54 % 13 >= 10 then 20 else c::integer % 54 % 13 end), 0)::integer from jsonb_array_elements_text(r.hands -> (j - 1)) c) order by j) into had from generate_series(1, 8) j;
  select coalesce(sum(had[j]), 0) into won from generate_series(1, 8) j where r.ins[j] and j <> p_seat;
  r.points[p_seat] := r.points[p_seat] + won; r.wins[p_seat] := r.wins[p_seat] + 1;
  r.result := jsonb_build_object('seat', p_seat - 1, 'won', won, 'names', to_jsonb(r.names), 'bots', to_jsonb(r.bots), 'had', to_jsonb(had),
    'hands', (select jsonb_agg(case when r.ins[j] then r.hands -> (j - 1) end order by j) from generate_series(1, 8) j));
  r.past := (select jsonb_agg(e order by n) from jsonb_array_elements(jsonb_build_array(jsonb_build_object('hand', r.hand, 'name', r.names[p_seat], 'won', won)) || r.past) with ordinality as x(e, n) where n <= 20);
  r.status := 'between'; r.step := r.step + 1; r.turn_at := null; r.due := 0; r.drawn := null; r.naked := 0; r.ready := array_fill(false, '{8}');
  r.next_at := clock_timestamp() + interval '20 seconds';
  return r;
end $$;

create or replace function private.uno_deal(r private.uno_rooms) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare i integer; at_ integer; seats boolean[];
begin
  select array_agg(r.bots[j] or (r.tokens[j] is not null and not r.away[j]) order by j) into seats from generate_series(1, 8) j;
  if cardinality(array_positions(seats, true)) < 2 or not exists (select 1 from generate_series(1, 8) j where seats[j] and not r.bots[j]) then return r; end if;
  r.ins := seats; r.hand := r.hand + 1; r.status := 'playing'; r.result := null; r.next_at := null; r.log := '[]'; r.dir := 1; r.due := 0; r.naked := 0;
  r.called := array_fill(false, '{8}'); r.ready := array_fill(false, '{8}'); r.lapses := array_fill(0, '{8}'); r.hands := '[[],[],[],[],[],[],[],[]]'; r.pile := '{}';
  -- One zero of each colour, two of every other face, four of each wild card.
  r.deck := array(select k + 54 * c from generate_series(0, 53) k, generate_series(0, 3) c where case when k >= 52 then true when k % 13 = 0 then c = 0 else c < 2 end order by gen_random_uuid());
  for i in 1..8 loop if r.ins[i] then r := private.uno_draw(r, i, 7); end if; end loop;
  -- The first card on the table is always a number.
  select n into at_ from unnest(r.deck) with ordinality as x(c, n) where c % 54 < 52 and c % 54 % 13 < 10 order by n limit 1;
  r.pile := array[r.deck[at_]]; r.colour := r.deck[at_] % 54 / 13; r.deck := r.deck[: at_ - 1] || r.deck[at_ + 1 :];
  r.starter := private.uno_next(r, case when r.starter = 0 then 8 else r.starter end);
  return private.uno_turn(r, r.starter);
end $$;

-- Puts down a card that may be played. `p_colour` only counts for a wild one.
create or replace function private.uno_play(r private.uno_rooms, p_card integer, p_colour integer) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare me integer := r.turn; k integer := p_card % 54; left_ integer; next_ integer; more integer := case when p_card % 54 = 53 then 4 when p_card % 54 < 52 and p_card % 54 % 13 = 12 then 2 else 0 end;
begin
  r.hands := jsonb_set(r.hands, array[(me - 1)::text], (select coalesce(jsonb_agg(c order by n), '[]') from jsonb_array_elements(r.hands -> (me - 1)) with ordinality as x(c, n) where c <> to_jsonb(p_card)));
  left_ := jsonb_array_length(r.hands -> (me - 1));
  r.pile := r.pile || p_card; r.colour := case when k >= 52 then p_colour else k / 13 end;
  r := private.uno_note(r, jsonb_build_object('t', 'play', 'seat', me - 1, 'card', p_card, 'colour', r.colour, 'left', left_));
  r.naked := 0;
  if left_ = 1 and not r.called[me] then r.naked := me; r.naked_at := clock_timestamp(); end if;
  if k < 52 and k % 13 = 11 then r.dir := -r.dir; end if;
  next_ := private.uno_next(r, me);
  if left_ = 0 then
    -- The last card still counts: whoever comes next draws before the points are added up.
    if r.due + more > 0 then r := private.uno_draw(r, next_, r.due + more); r := private.uno_note(r, jsonb_build_object('t', 'take', 'seat', next_ - 1, 'count', r.due + more)); end if;
    return private.uno_over(r, me);
  end if;
  if more > 0 and r.stack then r.due := r.due + more; return private.uno_turn(r, next_); end if;
  if more > 0 then
    r := private.uno_draw(r, next_, more); r := private.uno_note(r, jsonb_build_object('t', 'take', 'seat', next_ - 1, 'count', more));
    return private.uno_turn(r, private.uno_next(r, me, 2));
  end if;
  -- For two, turning around is as good as skipping.
  if k < 52 and (k % 13 = 10 or (k % 13 = 11 and cardinality(array_positions(r.ins, true)) = 2)) then
    r := private.uno_note(r, jsonb_build_object('t', 'skip', 'seat', next_ - 1));
    return private.uno_turn(r, private.uno_next(r, me, 2));
  end if;
  return private.uno_turn(r, next_);
end $$;

-- Draws what is due, or for something to play.
create or replace function private.uno_take(r private.uno_rooms) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare me integer := r.turn; n integer := 0; had integer; last_ integer;
begin
  if r.naked <> me then r.naked := 0; end if;
  if r.due > 0 then
    r := private.uno_draw(r, me, r.due); r := private.uno_note(r, jsonb_build_object('t', 'take', 'seat', me - 1, 'count', r.due)); r.due := 0;
    return private.uno_turn(r, private.uno_next(r, me));
  end if;
  loop
    had := jsonb_array_length(r.hands -> (me - 1));
    r := private.uno_draw(r, me, 1);
    exit when jsonb_array_length(r.hands -> (me - 1)) = had;
    n := n + 1; last_ := (r.hands -> (me - 1) ->> -1)::integer;
    if private.uno_can(r, last_) then r.drawn := last_; exit; end if;
    exit when not r.until_;
  end loop;
  r := private.uno_note(r, jsonb_build_object('t', case when n = 0 then 'pass' else 'draw' end, 'seat', me - 1, 'count', n));
  if r.drawn is null then return private.uno_turn(r, private.uno_next(r, me)); end if;
  -- Playing it is a choice, within the time that is left but never less than a few seconds.
  r.step := r.step + 1; r.turn_at := greatest(r.turn_at, clock_timestamp() - greatest(0, r.turn_ms - 8000) * interval '1 millisecond');
  return r;
end $$;
create or replace function private.uno_pass(r private.uno_rooms) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r := private.uno_note(r, jsonb_build_object('t', 'pass', 'seat', r.turn - 1, 'count', 0));
  return private.uno_turn(r, private.uno_next(r, r.turn));
end $$;
-- Somebody forgot to say that they have one card left.
create or replace function private.uno_caught(r private.uno_rooms, p_by integer) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare who integer := r.naked;
begin
  r := private.uno_draw(r, who, 2);
  return private.uno_note(r, jsonb_build_object('t', 'caught', 'seat', who - 1, 'by', p_by - 1, 'count', 2));
end $$;

-- A machine: keeps wild cards for later, and stops whoever is about to finish.
create or replace function private.uno_think(r private.uno_rooms) returns private.uno_rooms
language plpgsql volatile set search_path = '' as $$
declare me integer := r.turn; mine integer[] := private.uno_hand(r, r.turn); near_ boolean := jsonb_array_length(r.hands -> (private.uno_next(r, r.turn) - 1)) <= 2; best integer; tint integer;
begin
  if r.naked > 0 and r.naked <> me and clock_timestamp() > r.naked_at + interval '2 seconds' and random() < .6 then r := private.uno_caught(r, me); end if;
  if r.drawn is not null then best := r.drawn;
  else
    select c into best from unnest(mine) c where private.uno_can(r, c)
    order by case when c % 54 = 53 then case when near_ then 0 else 5 end when c % 54 = 52 then 4 when c % 54 % 13 >= 10 then case when near_ then 1 else 2 end else 3 end - random() * 1.5 limit 1;
  end if;
  if best is null then return private.uno_take(r); end if;
  select c % 54 / 13 into tint from unnest(mine) c where c % 54 < 52 group by 1 order by count(*) desc, random() limit 1;
  -- They forget now and then, too.
  if cardinality(mine) = 2 and random() < .85 then r.called[me] := true; r := private.uno_note(r, jsonb_build_object('t', 'last', 'seat', me - 1)); end if;
  return private.uno_play(r, best, coalesce(tint, floor(random() * 4)::integer));
end $$;

-- What a browser may ask --------------------------------------------------------------------------------------------------

create or replace function public.uno_create(p_token uuid, p_turn integer, p_stack boolean, p_until boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms;
begin
  if p_token is null or not coalesce(p_turn between 10 and 120, false) or p_stack is null or p_until is null then raise exception 'BAD_INPUT'; end if;
  delete from private.uno_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.uno_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.uno_rooms (id, turn_ms, stack, until_, owner) values ('2' || private.new_id(), p_turn * 1000, p_stack, p_until, p_token) returning * into r;
  return private.uno_view(r, p_token);
end $$;
create or replace function public.uno_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.uno_rooms;
begin
  select * into r from private.uno_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.uno_view(r, p_token);
end $$;

-- Sits down, changes seats between hands, or comes back from being away. During a hand a newcomer takes over from a machine
-- at once, cards and all; in an empty seat one waits for the next hand.
create or replace function public.uno_join(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms; i integer; want integer := p_seat + 1; called_ text := left(coalesce(p_name, ''), 24); pts integer := 0; won integer := 0;
begin
  if p_token is null or want not between 1 and 8 then raise exception 'BAD_INPUT'; end if;
  if not private.door_open(p_id, p_token) then raise exception 'ASK_FIRST'; end if;
  r := private.uno_locked(p_id); i := array_position(r.tokens, p_token);
  if i is not null and (want is null or want = i or r.status = 'playing') then
    if r.away[i] or r.lapses[i] > 0 then r.away[i] := false; r.lapses[i] := 0; r := private.uno_save(r); end if;
    return private.uno_view(r, p_token);
  end if;
  if want is null then
    select s into want from generate_series(1, 8) s where r.tokens[s] is null order by (r.status = 'playing' and r.bots[s] and r.ins[s]) desc, r.bots[s], s limit 1;
    if want is null then raise exception 'UNO_FULL'; end if;
  elsif r.tokens[want] is not null then raise exception 'SEAT_TAKEN'; end if;
  if i is not null then
    called_ := r.names[i]; pts := r.points[i]; won := r.wins[i];
    r.tokens[i] := null; r.names[i] := ''; r.points[i] := 0; r.wins[i] := 0; r.away[i] := false; r.ins[i] := false;
  end if;
  r.tokens[want] := p_token; r.names[want] := called_; r.bots[want] := false; r.points[want] := pts; r.wins[want] := won; r.away[want] := false; r.lapses[want] := 0; r.ready[want] := false;
  if r.status = 'playing' and r.turn = want then r.turn_at := clock_timestamp(); r.step := r.step + 1; end if;
  r := private.uno_save(r);
  perform private.door_yes(p_id, p_token);
  return private.uno_view(r, p_token);
end $$;

-- The host puts a machine in a seat or takes it out. One that is playing stays until the hand is over.
create or replace function public.uno_bot(p_id text, p_token uuid, p_seat integer, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms; i integer := p_seat + 1;
begin
  perform private.host_check(p_id, p_token);
  if not coalesce(i between 1 and 8, false) or p_on is null then raise exception 'BAD_INPUT'; end if;
  r := private.uno_locked(p_id);
  if r.tokens[i] is not null then raise exception 'SEAT_TAKEN'; end if;
  if r.bots[i] <> p_on and not (r.status = 'playing' and r.ins[i]) then
    r.bots[i] := p_on; r.points[i] := 0; r.wins[i] := 0;
    r.names[i] := case when p_on then (select 'Máy ' || n from generate_series(1, 8) n where 'Máy ' || n <> all (r.names) order by n limit 1) else '' end;
    r := private.uno_save(r);
  end if;
  return private.uno_view(r, p_token);
end $$;

-- The host starts; between hands also anybody who does not want to wait, once all people there agree.
create or replace function public.uno_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms;
begin
  perform private.host_check(p_id, p_token);
  r := private.uno_locked(p_id);
  if r.status <> 'playing' then
    -- New settings are taken over by the trigger while the room is not playing, so they are in place already.
    r := private.uno_deal(r);
    if r.status <> 'playing' then raise exception 'BAD_INPUT'; end if;
    r := private.uno_save(r);
  end if;
  return private.uno_view(r, p_token);
end $$;
create or replace function public.uno_ready(p_id text, p_token uuid, p_hand integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms := private.uno_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'between' and r.hand = p_hand then
    r.ready[me] := true; r.away[me] := false;
    if not exists (select 1 from generate_series(1, 8) i where r.tokens[i] is not null and not r.away[i] and not r.ready[i]) then r := private.uno_deal(r); end if;
    r := private.uno_save(r);
  end if;
  return private.uno_view(r, p_token);
end $$;

-- Everything a player does. `p_step` is what they saw, so a stale or repeated request changes nothing. A card is played with
-- {card, colour?, last?}, where last says that one will be left; {draw}, {pass}; {last} alone and {catch} at any time.
create or replace function public.uno_act(p_id text, p_token uuid, p_step integer, p_act jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms := private.uno_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end; card_ integer; tint integer;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status <> 'playing' or not r.ins[me] then return private.uno_view(r, p_token); end if;
  if coalesce(p_act ->> 'card', '0') !~ '^\d{1,3}$' or coalesce(p_act ->> 'colour', '0') !~ '^[0-3]$' then raise exception 'BAD_INPUT'; end if;
  if p_act ? 'card' or p_act ? 'draw' or p_act ? 'pass' then
    if r.step is distinct from p_step then return private.uno_view(r, p_token); end if;
    if r.turn <> me then raise exception 'NOT_YOUR_TURN'; end if;
    r.away[me] := false; r.lapses[me] := 0;
    if p_act ? 'draw' then
      if r.drawn is not null then raise exception 'BAD_INPUT'; end if;
      r := private.uno_take(r);
    elsif p_act ? 'pass' then
      if r.drawn is null then raise exception 'BAD_INPUT'; end if;
      r := private.uno_pass(r);
    else
      card_ := (p_act ->> 'card')::integer; tint := (p_act ->> 'colour')::integer;
      if card_ <> all (private.uno_hand(r, me)) or not private.uno_can(r, card_) or (r.drawn is not null and card_ <> r.drawn) or (card_ % 54 >= 52 and tint is null) then raise exception 'BAD_INPUT'; end if;
      if p_act -> 'last' = 'true' and jsonb_array_length(r.hands -> (me - 1)) = 2 then r.called[me] := true; r := private.uno_note(r, jsonb_build_object('t', 'last', 'seat', me - 1)); end if;
      r := private.uno_play(r, card_, tint);
    end if;
  elsif p_act ? 'last' then
    if r.naked <> me then return private.uno_view(r, p_token); end if;
    r.naked := 0; r.called[me] := true; r := private.uno_note(r, jsonb_build_object('t', 'last', 'seat', me - 1));
  elsif p_act ? 'catch' then
    -- Whoever just played gets a moment to say it.
    if r.naked = 0 or r.naked = me or clock_timestamp() < r.naked_at + interval '1500 milliseconds' then return private.uno_view(r, p_token); end if;
    r := private.uno_caught(r, me);
  else raise exception 'BAD_INPUT'; end if;
  return private.uno_view(private.uno_save(r), p_token);
end $$;

-- The server has no clock of its own: anybody seated may say that a machine is to move, a time is up or a hand is due.
create or replace function public.uno_tick(p_id text, p_token uuid, p_step integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms := private.uno_locked(p_id); ms integer; t integer;
begin
  if p_token is null or array_position(r.tokens, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.step is distinct from p_step then return private.uno_view(r, p_token); end if;
  if r.status = 'between' and r.next_at <= clock_timestamp() then r := private.uno_save(private.uno_deal(r));
  elsif r.status = 'playing' then
    ms := floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000); t := r.turn;
    if r.bots[t] then
      if ms >= (case when r.naked > 0 then 2800 else 900 end) then r := private.uno_save(private.uno_think(r)); end if;
    elsif ms >= (case when r.away[t] then 1500 else r.turn_ms + 800 end) then
      if not r.away[t] then r.lapses[t] := r.lapses[t] + 1; r.away[t] := r.lapses[t] >= 2; end if;
      r := private.uno_save(case when r.drawn is not null then private.uno_pass(r) else private.uno_take(r) end);
    end if;
  end if;
  return private.uno_view(r, p_token);
end $$;

-- Whoever leaves during a hand puts their cards under the pile of cards to draw.
create or replace function public.uno_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms := private.uno_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end; heir integer; playing boolean;
begin
  if i is not null then
    playing := r.status = 'playing' and r.ins[i];
    if playing then
      r := private.uno_note(r, jsonb_build_object('t', 'left', 'seat', i - 1, 'name', r.names[i]));
      heir := private.uno_next(r, i); r.deck := r.deck || private.uno_hand(r, i); r.hands := jsonb_set(r.hands, array[(i - 1)::text], '[]'); r.ins[i] := false;
      if r.naked = i then r.naked := 0; end if;
    end if;
    r.tokens[i] := null; r.names[i] := ''; r.points[i] := 0; r.wins[i] := 0; r.away[i] := false; r.lapses[i] := 0; r.ready[i] := false;
    if playing then
      if cardinality(array_positions(r.ins, true)) = 1 then r := private.uno_over(r, array_position(r.ins, true));
      -- What was due stays due, for the next one.
      elsif r.turn = i then r := private.uno_turn(r, heir); end if;
    end if;
    r := private.uno_save(r);
  end if;
  return private.uno_view(r, p_token);
end $$;

-- The parts every room shares, now with this one ----------------------------------------------------------------------------

create or replace function private.kind(p_id text) returns text language sql immutable set search_path = '' as $$
  select case when length(p_id) = 8 then '' when length(p_id) = 9 then (array['uno_', 'wolf_', 'four_', 'poker_', 'horse_', 'binh_', 'ship_', 'land_'])[position(left(p_id, 1) in '23456789')] end
$$;
drop trigger if exists hosted on private.uno_rooms;
create trigger hosted before insert or update on private.uno_rooms for each row execute function private.hosted();

alter function public.host_set(text, uuid, jsonb) rename to host_set_other;
alter function public.host_set_other(text, uuid, jsonb) set schema private;
create function public.host_set(p_id text, p_token uuid, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare turn_ integer;
begin
  if private.kind(p_id) is distinct from 'uno_' then return private.host_set_other(p_id, p_token, p_set); end if;
  perform private.host_check(p_id, p_token);
  turn_ := (p_set ->> 'turn')::integer;
  if not coalesce(turn_ between 10 and 120 and jsonb_typeof(p_set -> 'stack') = 'boolean' and jsonb_typeof(p_set -> 'until') = 'boolean', false) then raise exception 'BAD_INPUT'; end if;
  update private.uno_rooms set setup = jsonb_build_object('turn_ms', turn_ * 1000, 'stack', p_set -> 'stack', 'until_', p_set -> 'until') where id = lower(p_id);
  return private.host_told(p_id, p_token);
end $$;

alter function public.say(text, uuid, integer) rename to say_other;
alter function public.say_other(text, uuid, integer) set schema private;
create function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.uno_rooms; me integer; next jsonb;
begin
  if private.kind(p_id) is distinct from 'uno_' then return private.say_other(p_id, p_token, p_code); end if;
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
  r := private.uno_locked(p_id); me := case when p_token is not null then array_position(r.tokens, p_token) end;
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  next := private.say(r.says, (me - 1)::text, p_code);
  if next is not null then r.says := next; r := private.uno_save(r); end if;
  return private.uno_view(r, p_token);
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['uno_create(uuid, integer, boolean, boolean)', 'uno_state(text, uuid)', 'uno_join(text, uuid, text, integer)', 'uno_bot(text, uuid, integer, boolean)', 'uno_start(text, uuid)', 'uno_ready(text, uuid, integer)',
    'uno_act(text, uuid, integer, jsonb)', 'uno_tick(text, uuid, integer)', 'uno_leave(text, uuid)', 'host_set(text, uuid, jsonb)', 'say(text, uuid, integer)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
