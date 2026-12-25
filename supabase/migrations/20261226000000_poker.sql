-- Poker (no-limit Texas Hold'em) for two to eight people. Unlike the other games the server knows all the rules:
-- cards are secret, so it shuffles, deals, checks every bet and shares out the pot. Chips are points, never money.
-- Seats count from 1 in here and from 0 in what the browser gets. A card is rank * 4 + suit, rank 0 (two) to 12 (ace).
create table if not exists private.poker_rooms (
  id text primary key,
  start integer not null,
  big integer not null,
  turn_ms integer not null,
  tokens uuid[] not null default array_fill(null::uuid, '{8}'),
  names text[] not null default array_fill(''::text, '{8}'),
  stacks integer[] not null default array_fill(0, '{8}'),
  -- 0 plays, 1 asked to sit out, 2 was sat out after running out of time twice.
  away integer[] not null default array_fill(0, '{8}'),
  lapses integer[] not null default array_fill(0, '{8}'),
  -- Since when a seat has been resting or without chips.
  idle_at timestamptz[] not null default array_fill(null::timestamptz, '{8}'),
  -- Left in the middle of a hand: the seat is free once that hand is over.
  gone boolean[] not null default array_fill(false, '{8}'),
  -- waiting: before the first hand. between: a hand is over, or too few people for the next.
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'between')),
  hand integer not null default 0,
  -- Grows with every action, so a request sent twice is not played twice.
  step integer not null default 0,
  button integer not null default 0,
  side integer,
  turn_at timestamptz,
  next_at timestamptz not null default now(),
  board integer[] not null default '{}',
  deck integer[] not null default '{}',
  holes integer[] not null default array_fill(null::integer, '{16}'),
  dealt boolean[] not null default array_fill(false, '{8}'),
  live boolean[] not null default array_fill(false, '{8}'),
  -- Chips put in on this street, and in the whole hand.
  bets integer[] not null default array_fill(0, '{8}'),
  paid integer[] not null default array_fill(0, '{8}'),
  level integer not null default 0,
  raise_by integer not null default 0,
  -- The level each seat last answered; null for those who have not acted on this street.
  seen integer[] not null default array_fill(null::integer, '{8}'),
  did text[] not null default array_fill(null::text, '{8}'),
  result jsonb,
  past jsonb not null default '[]',
  -- Everybody who ever sat here: token, name, chips taken, chips carried away, hands dealt in.
  book jsonb not null default '[]',
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists poker_rooms_created_at on private.poker_rooms (created_at);
alter table private.poker_rooms enable row level security;

-- How good the best five of up to seven cards are; higher wins. The kind of hand is score / 13^5:
-- 0 high card, 1 pair, 2 two pairs, 3 three alike, 4 straight, 5 flush, 6 full house, 7 four alike, 8 straight flush.
create or replace function private.poker_score(cards integer[]) returns integer
language plpgsql immutable set search_path = '' as $$
declare
  n integer[] := array_fill(0, '{13}'); suits integer[] := array_fill(0, '{4}'); c integer; k integer; q integer := 0; run integer;
  flush integer; same boolean[]; straight integer; fours integer; trips integer; pair integer; second integer; picks integer[]; kind integer; need integer; total integer;
begin
  foreach c in array cards loop
    n[c / 4 + 1] := n[c / 4 + 1] + 1; suits[c % 4 + 1] := suits[c % 4 + 1] + 1;
  end loop;
  for k in 1..4 loop if suits[k] >= 5 then flush := k - 1; end if; end loop;
  -- Straights: ranks five in a row, where the ace also stands below the two. First within the flush, then among all.
  for q in 1..2 loop
    if q = 1 and flush is null then continue; end if;
    select array_agg(case when q = 1 then i * 4 + flush = any (cards) else n[i + 1] > 0 end order by i) into same from generate_series(0, 12) i;
    run := case when same[13] then 1 else 0 end; straight := null;
    for k in 1..13 loop
      run := case when same[k] then run + 1 else 0 end;
      if run >= 5 then straight := k - 1; end if;
    end loop;
    if straight is not null then
      if q = 1 then return 8 * 371293 + straight * 28561; end if;
      exit;
    end if;
  end loop;
  for k in reverse 13..1 loop
    if n[k] = 4 and fours is null then fours := k - 1;
    elsif n[k] = 3 and trips is null then trips := k - 1;
    elsif n[k] >= 2 and pair is null then pair := k - 1;
    elsif n[k] >= 2 and second is null then second := k - 1; end if;
  end loop;
  if fours is not null then kind := 7; picks := array[fours]; need := 1;
  elsif trips is not null and pair is not null then return 6 * 371293 + trips * 28561 + pair * 2197;
  elsif flush is not null then
    kind := 5; need := 0;
    picks := array(select x / 4 from unnest(cards) x where x % 4 = flush order by x desc limit 5);
  elsif straight is not null then return 4 * 371293 + straight * 28561;
  elsif trips is not null then kind := 3; picks := array[trips]; need := 2;
  elsif second is not null then kind := 2; picks := array[pair, second]; need := 1;
  elsif pair is not null then kind := 1; picks := array[pair]; need := 3;
  else kind := 0; picks := '{}'; need := 5; end if;
  if need > 0 then picks := picks || array(select i from generate_series(0, 12) i where n[i + 1] > 0 and i <> all (picks) order by i desc limit need); end if;
  total := kind;
  for k in 1..5 loop total := total * 13 + coalesce(picks[k], 0); end loop;
  return total;
end $$;

-- The first marked seat after `p_from`, going round; that seat itself comes last.
create or replace function private.poker_next(flags boolean[], p_from integer) returns integer
language sql immutable set search_path = '' as $$
  select i from (select (p_from - 1 + n) % 8 + 1 as i, n from generate_series(1, 8) n) x where flags[i] order by n limit 1
$$;
create or replace function private.poker_count(flags boolean[]) returns integer language sql immutable set search_path = '' as $$
  select cardinality(array_positions(flags, true))
$$;
create or replace function private.poker_seat(r private.poker_rooms, p_token uuid) returns integer
language sql immutable set search_path = '' as $$
  -- Without the first check, no token at all would match an empty seat.
  select case when p_token is not null and not r.gone[array_position(r.tokens, p_token)] then array_position(r.tokens, p_token) end
$$;
-- Who gets cards in the next hand.
create or replace function private.poker_ready(r private.poker_rooms) returns boolean[]
language sql immutable set search_path = '' as $$
  select array_agg(r.tokens[i] is not null and r.stacks[i] > 0 and r.away[i] = 0 and not r.gone[i] order by i) from generate_series(1, 8) i
$$;
create or replace function private.poker_may_raise(r private.poker_rooms, i integer) returns boolean
language sql immutable set search_path = '' as $$
  select (r.seen[i] is null or r.level - r.seen[i] >= r.raise_by) and r.bets[i] + r.stacks[i] > r.level
    and exists (select 1 from generate_series(1, 8) j where j <> i and r.live[j] and r.stacks[j] > 0)
$$;
-- Someone who is no longer there is not waited for.
create or replace function private.poker_limit(r private.poker_rooms) returns integer
language sql immutable set search_path = '' as $$ select case when r.away[r.side] = 2 then 2500 else r.turn_ms end $$;

create or replace function private.poker_note(p_book jsonb, p_token uuid, p_name text, p_in integer, p_out integer, p_hands integer) returns jsonb
language sql immutable set search_path = '' as $$
  select case when exists (select 1 from jsonb_array_elements(p_book) e where e ->> 't' = p_token::text)
    then (select jsonb_agg(case when e ->> 't' = p_token::text
      then jsonb_build_object('t', p_token, 'n', p_name, 'i', (e ->> 'i')::integer + p_in, 'o', (e ->> 'o')::integer + p_out, 'h', (e ->> 'h')::integer + p_hands) else e end order by n)
      from jsonb_array_elements(p_book) with ordinality as x(e, n))
    else p_book || jsonb_build_object('t', p_token, 'n', p_name, 'i', p_in, 'o', p_out, 'h', p_hands) end
$$;

-- Everything one person may see. The deck, tokens and other people's cards stay here; a showdown puts the
-- cards of those still in into `result`.
create or replace function private.poker_view(r private.poker_rooms, p_token uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare me integer := private.poker_seat(r, p_token); now_ timestamptz := clock_timestamp(); mine boolean;
begin
  mine := coalesce(r.status = 'playing' and r.side = me, false);
  return jsonb_build_object(
    'id', r.id, 'start', r.start, 'big', r.big, 'turnMs', r.turn_ms, 'status', r.status, 'hand', r.hand, 'step', r.step,
    'seat', me - 1, 'button', nullif(r.button, 0) - 1, 'side', r.side - 1, 'board', to_jsonb(r.board),
    'pot', case when r.status = 'between' then (select sum((e ->> 'amount')::integer) from jsonb_array_elements(r.result -> 'pots') e) else (select sum(p) from unnest(r.paid) p) end, 'level', r.level,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from now_ - r.turn_at) * 1000))::bigint end,
    'limitMs', case when r.side is null then r.turn_ms else private.poker_limit(r) end,
    'nextMs', case when r.status = 'between' and private.poker_count(private.poker_ready(r)) > 1 then greatest(0, floor(extract(epoch from r.next_at - now_) * 1000))::bigint end,
    'seats', (select jsonb_agg(case when r.tokens[i] is not null then jsonb_build_object('name', r.names[i], 'stack', r.stacks[i], 'bet', r.bets[i], 'dealt', r.dealt[i], 'live', r.live[i],
      'away', r.away[i] > 0, 'gone', r.gone[i], 'did', r.did[i]) end order by i) from generate_series(1, 8) i),
    'cards', case when r.dealt[me] then to_jsonb(r.holes[2 * me - 1 : 2 * me]) end,
    'lapses', r.lapses[me],
    'can', case when mine then jsonb_build_object('call', least(greatest(r.level - r.bets[me], 0), r.stacks[me]),
      'min', case when private.poker_may_raise(r, me) then least(r.level + r.raise_by, r.bets[me] + r.stacks[me]) end, 'max', r.bets[me] + r.stacks[me]) end,
    'result', case when r.status = 'between' then r.result end, 'past', r.past, 'says', private.heard(r.says), 'version', r.version,
    'book', (select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'n', 'hands', (e ->> 'h')::integer, 'seat', at - 1, 'me', e ->> 't' = p_token::text,
        'net', (e ->> 'o')::integer - (e ->> 'i')::integer + coalesce(r.stacks[at] + case when r.status = 'playing' then r.paid[at] else 0 end, 0)) order by n), '[]')
      from (select e, n, array_position(r.tokens, (e ->> 't')::uuid) as at from jsonb_array_elements(r.book) with ordinality as x(e, n)) y));
end $$;

create or replace function private.poker_save(r private.poker_rooms) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r.version := r.version + 1;
  update private.poker_rooms set (tokens, names, stacks, away, lapses, idle_at, gone, status, hand, step, button, side, turn_at, next_at, board, deck, holes, dealt, live, bets, paid, level, raise_by, seen, did, result, past, book, says, version)
    = (r.tokens, r.names, r.stacks, r.away, r.lapses, r.idle_at, r.gone, r.status, r.hand, r.step, r.button, r.side, r.turn_at, r.next_at, r.board, r.deck, r.holes, r.dealt, r.live, r.bets, r.paid, r.level, r.raise_by, r.seen, r.did, r.result, r.past, r.book, r.says, r.version)
  where id = r.id;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

create or replace function private.poker_locked(p_id text) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.poker_rooms;
begin
  select * into r from private.poker_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

create or replace function private.poker_put(r private.poker_rooms, i integer, p_amount integer) returns private.poker_rooms
language plpgsql immutable set search_path = '' as $$
declare a integer := least(p_amount, r.stacks[i]);
begin
  r.stacks[i] := r.stacks[i] - a; r.bets[i] := r.bets[i] + a; r.paid[i] := r.paid[i] + a;
  return r;
end $$;

-- Empties a seat and writes down what its owner takes along.
create or replace function private.poker_free(r private.poker_rooms, i integer) returns private.poker_rooms
language plpgsql immutable set search_path = '' as $$
begin
  r.book := private.poker_note(r.book, r.tokens[i], r.names[i], 0, r.stacks[i], 0);
  r.tokens[i] := null; r.names[i] := ''; r.stacks[i] := 0; r.away[i] := 0; r.lapses[i] := 0; r.idle_at[i] := null; r.gone[i] := false;
  r.dealt[i] := false; r.live[i] := false; r.did[i] := null; r.bets[i] := 0; r.paid[i] := 0; r.holes[2 * i - 1] := null; r.holes[2 * i] := null;
  return r;
end $$;

-- Ends the hand: gives back what nobody called, splits the rest into pots by how much each person still in has
-- paid, and gives each pot to the best hand among those who paid for it.
create or replace function private.poker_finish(r private.poker_rooms) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
declare
  shown boolean := private.poker_count(r.live) > 1; from_ integer := cardinality(r.board); top integer; second integer; who integer;
  cuts integer[]; cut integer; lo integer := 0; pot integer; best integer; scores integer[] := array_fill(0, '{8}'); winners integer[]; k integer; i integer;
  won integer[] := array_fill(0, '{8}'); pots jsonb := '[]'; back jsonb; gain integer;
begin
  if shown then
    r.board := r.board || r.deck[1 : 5 - from_];
    for i in 1..8 loop if r.live[i] then scores[i] := private.poker_score(r.holes[2 * i - 1 : 2 * i] || r.board); end if; end loop;
  end if;
  select max(p) into top from unnest(r.paid) p;
  select p into second from unnest(r.paid) p order by p desc offset 1 limit 1;
  who := array_position(r.paid, top);
  if top > second and r.live[who] then
    r.paid[who] := second; r.stacks[who] := r.stacks[who] + top - second;
    back := jsonb_build_object('seat', who - 1, 'amount', top - second);
  end if;
  cuts := array(select distinct r.paid[j] from generate_series(1, 8) j where r.live[j] order by 1);
  foreach cut in array cuts loop
    -- Chips of people who folded after paying more than anyone still in belong to the last pot.
    select sum(case when cut = cuts[cardinality(cuts)] then p else least(p, cut) end - least(p, lo)) into pot from unnest(r.paid) p;
    select max(scores[j]) into best from generate_series(1, 8) j where r.live[j] and r.paid[j] >= cut;
    -- From the dealer's left, so that the odd chips go to the first of them.
    winners := array(select j from (select (r.button - 1 + n) % 8 + 1 as j, n from generate_series(1, 8) n) x where r.live[j] and r.paid[j] >= cut and scores[j] = best order by n);
    if pot > 0 then
      for k in 1..cardinality(winners) loop
        gain := pot / cardinality(winners) + case when k <= pot % cardinality(winners) then 1 else 0 end;
        won[winners[k]] := won[winners[k]] + gain; r.stacks[winners[k]] := r.stacks[winners[k]] + gain;
      end loop;
      pots := pots || jsonb_build_object('amount', pot, 'winners', (select jsonb_agg(w - 1) from unnest(winners) w));
    end if;
    lo := cut;
  end loop;
  r.result := jsonb_build_object('showdown', shown, 'from', from_, 'pots', pots, 'won', to_jsonb(won), 'back', back, 'names', to_jsonb(r.names),
    'shown', case when shown then (select jsonb_object_agg(j - 1, to_jsonb(r.holes[2 * j - 1 : 2 * j])) from generate_series(1, 8) j where r.live[j]) else '{}'::jsonb end);
  r.past := (select jsonb_agg(e order by n) from jsonb_array_elements(jsonb_build_array(jsonb_build_object('hand', r.hand, 'won',
      (select jsonb_agg(jsonb_build_object('name', r.names[j], 'amount', won[j], 'kind', case when shown then scores[j] / 371293 end) order by won[j] desc) from generate_series(1, 8) j where won[j] > 0))) || r.past)
    with ordinality as x(e, n) where n <= 10);
  r.status := 'between'; r.side := null; r.turn_at := null;
  -- Time to look: longer with cards on the table, and longer still when they are turned over one street at a time.
  r.next_at := clock_timestamp() + interval '1 millisecond' * case when shown then 7000 + 1100 * (case when from_ < 3 then 3 when from_ < 5 then 5 - from_ else 0 end) else 4000 end;
  for i in 1..8 loop
    if r.gone[i] then r := private.poker_free(r, i);
    elsif r.tokens[i] is not null and r.stacks[i] = 0 then r.idle_at[i] := coalesce(r.idle_at[i], clock_timestamp()); end if;
  end loop;
  return r;
end $$;

-- Finds who acts next, dealing the next street when everybody has answered.
create or replace function private.poker_advance(r private.poker_rooms) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
declare due boolean[]; n integer;
begin
  loop
    if private.poker_count(r.live) = 1 then return private.poker_finish(r); end if;
    -- The last person with chips has nothing to decide once the bets of the others are met.
    select array_agg(r.live[i] and r.stacks[i] > 0 and (r.seen[i] is null or r.bets[i] < r.level)
      and exists (select 1 from generate_series(1, 8) j where j <> i and r.live[j] and (r.stacks[j] > 0 or r.bets[j] > r.bets[i])) order by i) into due from generate_series(1, 8) i;
    n := private.poker_next(due, r.side);
    if n is not null then r.side := n; r.turn_at := clock_timestamp(); return r; end if;
    if cardinality(r.board) = 5 or (select count(*) from generate_series(1, 8) i where r.live[i] and r.stacks[i] > 0) < 2 then return private.poker_finish(r); end if;
    n := case when cardinality(r.board) = 0 then 3 else 1 end;
    r.board := r.board || r.deck[1 : n]; r.deck := r.deck[n + 1 : cardinality(r.deck)];
    r.bets := array_fill(0, '{8}'); r.seen := array_fill(null::integer, '{8}'); r.level := 0; r.raise_by := r.big; r.side := r.button;
    select array_agg(case when r.did[i] in ('fold', 'allin') then r.did[i] end order by i) into r.did from generate_series(1, 8) i;
  end loop;
end $$;

create or replace function private.poker_deal(r private.poker_rooms) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
declare ready boolean[] := private.poker_ready(r); low integer; high integer; i integer; at integer := 1;
begin
  if private.poker_count(ready) < 2 then return r; end if;
  r.hand := r.hand + 1; r.step := 0; r.status := 'playing'; r.result := null; r.board := '{}';
  r.dealt := ready; r.live := ready; r.holes := array_fill(null::integer, '{16}');
  r.bets := array_fill(0, '{8}'); r.paid := array_fill(0, '{8}'); r.seen := array_fill(null::integer, '{8}'); r.did := array_fill(null::text, '{8}');
  r.button := private.poker_next(ready, r.button);
  -- random() can be guessed from earlier values; this source cannot.
  r.deck := array(select c from generate_series(0, 51) c order by gen_random_uuid());
  for i in 1..8 loop
    if ready[i] then
      r.holes[2 * i - 1] := r.deck[at]; r.holes[2 * i] := r.deck[at + 1]; at := at + 2;
      r.book := private.poker_note(r.book, r.tokens[i], r.names[i], 0, 0, 1);
    end if;
  end loop;
  r.deck := r.deck[at : 52];
  -- With two people the dealer posts the small blind and acts first.
  low := case when private.poker_count(ready) = 2 then r.button else private.poker_next(ready, r.button) end;
  high := private.poker_next(ready, low);
  r := private.poker_put(r, low, r.big / 2); r := private.poker_put(r, high, r.big);
  r.did[low] := case when r.stacks[low] = 0 then 'allin' else 'small' end; r.did[high] := case when r.stacks[high] = 0 then 'allin' else 'big' end;
  r.level := r.big; r.raise_by := r.big; r.side := high;
  return private.poker_advance(r);
end $$;

create or replace function private.poker_play(r private.poker_rooms, i integer, p_move text, p_to integer default null) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
declare top integer := r.bets[i] + r.stacks[i];
begin
  if p_move = 'fold' then r.live[i] := false; r.did[i] := 'fold';
  elsif p_move = 'check' and r.bets[i] >= r.level then r.did[i] := 'check';
  elsif p_move = 'call' and r.bets[i] < r.level then
    r := private.poker_put(r, i, r.level - r.bets[i]);
    r.did[i] := case when r.stacks[i] = 0 then 'allin' else 'call' end;
  elsif p_move = 'raise' and private.poker_may_raise(r, i) and p_to > r.level and p_to <= top and p_to >= least(r.level + r.raise_by, top) then
    r.did[i] := case when p_to = top then 'allin' when r.level = 0 then 'bet' else 'raise' end;
    r := private.poker_put(r, i, p_to - r.bets[i]);
    r.raise_by := greatest(r.raise_by, p_to - r.level); r.level := p_to;
  else raise exception 'BAD_BET'; end if;
  r.seen[i] := r.level; r.step := r.step + 1;
  return private.poker_advance(r);
end $$;

-- After somebody sat down, came back or took chips: a table that had stopped goes on after a short pause.
create or replace function private.poker_wake(r private.poker_rooms, was boolean[]) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
begin
  if r.status = 'between' and private.poker_count(was) < 2 then r.next_at := greatest(r.next_at, clock_timestamp() + interval '3 seconds'); end if;
  return private.poker_save(r);
end $$;

create or replace function private.poker_sit(r private.poker_rooms, i integer, p_token uuid, p_name text) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r.tokens[i] := p_token; r.names[i] := coalesce(nullif(left(btrim(coalesce(p_name, '')), 24), ''), 'Người chơi ' || i); r.stacks[i] := r.start;
  -- A long evening: the oldest of those who have left makes room, first of all somebody who never played.
  if jsonb_array_length(r.book) >= 60 and not exists (select 1 from jsonb_array_elements(r.book) e where e ->> 't' = p_token::text) then
    r.book := r.book - (select n::integer - 1 from jsonb_array_elements(r.book) with ordinality as x(e, n)
      where array_position(r.tokens, (e ->> 't')::uuid) is null order by (e ->> 'h')::integer > 0, n limit 1);
  end if;
  r.book := private.poker_note(r.book, p_token, r.names[i], r.start, 0, 0);
  return r;
end $$;

create or replace function public.poker_create(p_token uuid, p_name text, p_start integer, p_big integer, p_turn integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms;
begin
  if p_token is null or p_big is null or p_big not between 2 and 1000 or p_big % 2 = 1 or p_start is null or p_start not between p_big * 10 and 100000
     or p_turn is null or p_turn not between 10 and 120 then raise exception 'BAD_INPUT'; end if;
  delete from private.poker_rooms where created_at < now() - interval '7 days';
  -- Tokens are free to make, so this slows abuse rather than stopping it.
  if (select count(*) from private.poker_rooms where created_at > now() - interval '1 minute' and p_token = any (tokens)) >= 30
     or (select count(*) from private.poker_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.poker_rooms (id, start, big, turn_ms) values ('5' || private.new_id(), p_start, p_big, p_turn * 1000) returning * into r;
  return private.poker_view(private.poker_save(private.poker_sit(r, 1, p_token, p_name)), p_token);
end $$;

create or replace function public.poker_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.poker_rooms;
begin
  select * into r from private.poker_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.poker_view(r, p_token);
end $$;

create or replace function public.poker_join(p_id text, p_token uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); i integer := array_position(r.tokens, p_token); was boolean[] := private.poker_ready(r);
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if i is not null then
    -- Back before the hand they left was over.
    if r.gone[i] then r.gone[i] := false; r := private.poker_save(r); end if;
    return private.poker_view(r, p_token);
  end if;
  select s into i from unnest('{1,5,3,7,2,6,4,8}'::integer[]) with ordinality as x(s, n) where r.tokens[s] is null order by n limit 1;
  if i is null then
    -- A full table makes room by letting go of someone who stopped answering, or has not played for a while.
    select s into i from generate_series(1, 8) s where (r.away[s] = 2 or r.idle_at[s] < clock_timestamp() - interval '3 minutes') and not (r.status = 'playing' and r.dealt[s])
      order by r.away[s] = 2 desc, r.idle_at[s] limit 1;
    if i is null then raise exception 'POKER_FULL'; end if;
    r := private.poker_free(r, i);
  end if;
  return private.poker_view(private.poker_wake(private.poker_sit(r, i, p_token, p_name), was), p_token);
end $$;

create or replace function public.poker_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id);
begin
  if private.poker_seat(r, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'waiting' and private.poker_count(private.poker_ready(r)) > 1 then r := private.poker_save(private.poker_deal(r)); end if;
  return private.poker_view(r, p_token);
end $$;

-- fold, check, call, or raise to `p_to` chips on this street. Anything but the action now asked for changes nothing.
create or replace function public.poker_act(p_id text, p_token uuid, p_hand integer, p_step integer, p_move text, p_to integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); me integer := private.poker_seat(r, p_token);
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.hand = p_hand and r.step = p_step and r.side = me then
    r.lapses[me] := 0;
    if r.away[me] = 2 then r.away[me] := 0; r.idle_at[me] := null; end if;
    r := private.poker_save(private.poker_play(r, me, p_move, p_to));
  end if;
  return private.poker_view(r, p_token);
end $$;

-- Whoever has the table open calls this when a time is up; the server checks that it really is.
create or replace function public.poker_tick(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); s integer := r.side;
begin
  -- Not an error: the seat may just have been given up while this was on its way.
  if private.poker_seat(r, p_token) is null then return private.poker_view(r, p_token); end if;
  if r.status = 'playing' and clock_timestamp() >= r.turn_at + private.poker_limit(r) * interval '1 millisecond' then
    r.lapses[s] := r.lapses[s] + 1;
    if r.lapses[s] >= 2 then r.away[s] := 2; r.idle_at[s] := coalesce(r.idle_at[s], clock_timestamp()); end if;
    r := private.poker_save(private.poker_play(r, s, case when r.bets[s] >= r.level then 'check' else 'fold' end));
  elsif r.status = 'between' and clock_timestamp() >= r.next_at and private.poker_count(private.poker_ready(r)) > 1 then
    r := private.poker_save(private.poker_deal(r));
  end if;
  return private.poker_view(r, p_token);
end $$;

-- Sits out from the next hand on, or comes back.
create or replace function public.poker_rest(p_id text, p_token uuid, p_away boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); me integer := private.poker_seat(r, p_token); was boolean[] := private.poker_ready(r);
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  r.away[me] := case when coalesce(p_away, false) then 1 else 0 end; r.lapses[me] := 0;
  r.idle_at[me] := case when r.away[me] = 1 or r.stacks[me] = 0 then coalesce(r.idle_at[me], clock_timestamp()) end;
  return private.poker_view(private.poker_wake(r, was), p_token);
end $$;

-- Another starting stack for someone who has nothing left.
create or replace function public.poker_refill(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); me integer := private.poker_seat(r, p_token); was boolean[] := private.poker_ready(r);
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.stacks[me] = 0 and not (r.status = 'playing' and r.live[me]) then
    r.stacks[me] := r.start; r.away[me] := 0; r.lapses[me] := 0; r.idle_at[me] := null;
    r.book := private.poker_note(r.book, p_token, r.names[me], r.start, 0, 0);
    r := private.poker_wake(r, was);
  end if;
  return private.poker_view(r, p_token);
end $$;

-- Leaving folds the hand. Someone all in has nothing left to decide, so their hand still counts.
create or replace function public.poker_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); me integer := private.poker_seat(r, p_token); side integer := r.side; since timestamptz := r.turn_at; streets integer := cardinality(r.board);
begin
  if me is null then return private.poker_view(r, p_token); end if;
  if r.status = 'playing' and r.dealt[me] then
    r.gone[me] := true;
    if r.live[me] and r.stacks[me] > 0 then
      r.live[me] := false; r.did[me] := 'fold';
      -- Asks the person whose turn it is first, and keeps their clock running.
      if side <> me then r.side := (side + 6) % 8 + 1; end if;
      r := private.poker_advance(r);
      -- For the same person still thinking nothing has changed, so what they are about to send stays good.
      if r.side = side and cardinality(r.board) = streets then r.turn_at := since; else r.step := r.step + 1; end if;
    end if;
  else r := private.poker_free(r, me); end if;
  return private.poker_view(private.poker_save(r), p_token);
end $$;

-- As before, with tables for poker added.
create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; q private.four_rooms; t private.poker_rooms; next jsonb;
begin
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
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

revoke execute on all functions in schema private from public;
revoke execute on function public.poker_create(uuid, text, integer, integer, integer), public.poker_state(text, uuid), public.poker_join(text, uuid, text), public.poker_start(text, uuid),
  public.poker_act(text, uuid, integer, integer, text, integer), public.poker_tick(text, uuid), public.poker_rest(text, uuid, boolean), public.poker_refill(text, uuid), public.poker_leave(text, uuid) from public;
grant execute on function public.poker_create(uuid, text, integer, integer, integer), public.poker_state(text, uuid), public.poker_join(text, uuid, text), public.poker_start(text, uuid),
  public.poker_act(text, uuid, integer, integer, text, integer), public.poker_tick(text, uuid), public.poker_rest(text, uuid, boolean), public.poker_refill(text, uuid), public.poker_leave(text, uuid) to anon, authenticated;
