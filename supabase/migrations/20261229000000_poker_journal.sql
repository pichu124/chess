-- A journal of poker hands. Each person can look back at the hands they were dealt, and gets to see no more than they
-- saw at the table: their own two cards, the board, the betting, and cards that were turned over at a showdown.
alter table private.poker_rooms add column if not exists acts jsonb not null default '[]';
comment on column private.poker_rooms.acts is 'What everybody did in this hand: [seat from 0, action, chips in on this street, cards on the board]';

create table if not exists private.poker_hands (
  room text not null references private.poker_rooms (id) on delete cascade,
  hand integer not null,
  -- Whoever was dealt in, by seat. Their cards are all in here and never leave the server as they are.
  tokens uuid[] not null,
  holes integer[] not null,
  -- What the whole table saw.
  open jsonb not null,
  at timestamptz not null default now(),
  primary key (room, hand)
);
alter table private.poker_hands enable row level security;

create or replace function private.poker_did(r private.poker_rooms, i integer) returns jsonb
language sql immutable set search_path = '' as $$
  select r.acts || jsonb_build_array(jsonb_build_array(i - 1, r.did[i], r.bets[i], cardinality(r.board)))
$$;

-- As before, with the actions kept.
create or replace function private.poker_save(r private.poker_rooms) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
begin
  r.version := r.version + 1;
  update private.poker_rooms set (tokens, names, stacks, away, lapses, idle_at, gone, status, hand, step, button, side, turn_at, next_at, board, deck, holes, dealt, live, bets, paid, level, raise_by, seen, did, result, past, book, says, acts, version)
    = (r.tokens, r.names, r.stacks, r.away, r.lapses, r.idle_at, r.gone, r.status, r.hand, r.step, r.button, r.side, r.turn_at, r.next_at, r.board, r.deck, r.holes, r.dealt, r.live, r.bets, r.paid, r.level, r.raise_by, r.seen, r.did, r.result, r.past, r.book, r.says, r.acts, r.version)
  where id = r.id;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

-- As before, and writes the hand down for the journal while everybody in it still has their seat.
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
  insert into private.poker_hands (room, hand, tokens, holes, open)
    select r.id, r.hand, array_agg(case when r.dealt[j] then r.tokens[j] end order by j), r.holes,
      jsonb_build_object('hand', r.hand, 'big', r.big, 'button', r.button - 1, 'board', to_jsonb(r.board), 'acts', r.acts, 'result', r.result,
        'names', jsonb_agg(case when r.dealt[j] then r.names[j] end order by j), 'stacks', jsonb_agg(case when r.dealt[j] then r.stacks[j] - won[j] + r.paid[j] end order by j), 'paid', to_jsonb(r.paid))
    from generate_series(1, 8) j
    on conflict do nothing;
  -- A table that never stops keeps its latest hands only.
  delete from private.poker_hands where room = r.id and hand <= r.hand - 500;
  r.status := 'between'; r.side := null; r.turn_at := null;
  -- Time to look: longer with cards on the table, and longer still when they are turned over one street at a time.
  r.next_at := clock_timestamp() + interval '1 millisecond' * case when shown then 7000 + 1100 * (case when from_ < 3 then 3 when from_ < 5 then 5 - from_ else 0 end) else 4000 end;
  for i in 1..8 loop
    if r.gone[i] then r := private.poker_free(r, i);
    elsif r.tokens[i] is not null and r.stacks[i] = 0 then r.idle_at[i] := coalesce(r.idle_at[i], clock_timestamp()); end if;
  end loop;
  return r;
end $$;

create or replace function private.poker_deal(r private.poker_rooms) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
declare ready boolean[] := private.poker_ready(r); low integer; high integer; i integer; at integer := 1;
begin
  if private.poker_count(ready) < 2 then return r; end if;
  r.hand := r.hand + 1; r.step := 0; r.status := 'playing'; r.result := null; r.board := '{}'; r.acts := '[]';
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
  r.acts := private.poker_did(r, low); r.acts := private.poker_did(r, high);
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
  r.acts := private.poker_did(r, i);
  r.seen[i] := r.level; r.step := r.step + 1;
  return private.poker_advance(r);
end $$;

create or replace function public.poker_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); me integer := private.poker_seat(r, p_token); side integer := r.side; since timestamptz := r.turn_at; streets integer := cardinality(r.board);
begin
  if me is null then return private.poker_view(r, p_token); end if;
  if r.status = 'playing' and r.dealt[me] then
    r.gone[me] := true;
    if r.live[me] and r.stacks[me] > 0 then
      r.live[me] := false; r.did[me] := 'fold'; r.acts := private.poker_did(r, me);
      -- Asks the person whose turn it is first, and keeps their clock running.
      if side <> me then r.side := (side + 6) % 8 + 1; end if;
      r := private.poker_advance(r);
      -- For the same person still thinking nothing has changed, so what they are about to send stays good.
      if r.side = side and cardinality(r.board) = streets then r.turn_at := since; else r.step := r.step + 1; end if;
    end if;
  else r := private.poker_free(r, me); end if;
  return private.poker_view(private.poker_save(r), p_token);
end $$;

-- The hands after `p_after` that this person was dealt, newest first. Other people's cards are only in `result.shown`,
-- which holds the hands turned over at a showdown and nothing else.
create or replace function public.poker_hands(p_id text, p_token uuid, p_after integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if not exists (select 1 from private.poker_rooms where id = lower(p_id)) then raise exception 'ROOM_NOT_FOUND'; end if;
  return (select coalesce(jsonb_agg(h.open || jsonb_build_object('at', h.at, 'seat', h.me - 1, 'cards', to_jsonb(h.holes[2 * h.me - 1 : 2 * h.me])) order by h.hand desc), '[]')
    from (select *, array_position(tokens, p_token) as me from private.poker_hands
      where room = lower(p_id) and hand > coalesce(p_after, 0) and p_token = any (tokens) order by hand desc limit 100) h);
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on function public.poker_hands(text, uuid, integer) from public;
grant execute on function public.poker_hands(text, uuid, integer) to anon, authenticated;
