-- Rooms for two to four people playing Bài binh. The server deals, so nobody sees another hand before all are laid out,
-- and it counts the rows. Points are what one wins from another, so a room always adds up to nothing. Never money.
-- Seats count from 1 in here and from 0 in what the browser gets. Cards are written as in poker: rank * 4 + suit.
-- A layout is thirteen cards: five for the first row, five for the second, three for the last.
create table if not exists private.binh_rooms (
  id text primary key,
  turn_ms integer not null,
  -- Whether the app may suggest a layout. Only the browsers use it.
  hints boolean not null,
  tokens uuid[] not null default '{null,null,null,null}',
  names text[] not null default '{"","","",""}',
  -- Resting: not dealt in until they are back. Set by themselves or after running out of time twice.
  away boolean[] not null default '{f,f,f,f}',
  lapses integer[] not null default '{0,0,0,0}',
  -- Left during a hand; the seat is freed when it is over.
  gone boolean[] not null default '{f,f,f,f}',
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'between')),
  hand integer not null default 0,
  turn_at timestamptz,
  next_at timestamptz,
  dealt boolean[] not null default '{f,f,f,f}',
  done boolean[] not null default '{f,f,f,f}',
  -- Wants the next hand now.
  ready boolean[] not null default '{f,f,f,f}',
  -- Thirteen for each seat: as dealt, and as laid out.
  cards integer[] not null default array_fill(null::integer, '{52}'),
  laid integer[] not null default array_fill(null::integer, '{52}'),
  result jsonb,
  past jsonb not null default '[]',
  -- Everybody who played here: [{t: token, n: name, h: hands, p: points}].
  book jsonb not null default '[]',
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists binh_rooms_created_at on private.binh_rooms (created_at);
alter table private.binh_rooms enable row level security;

create or replace function private.binh_view(r private.binh_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'hints', r.hints, 'status', r.status, 'hand', r.hand,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    'nextMs', case when r.next_at is not null then greatest(0, ceil(extract(epoch from r.next_at - clock_timestamp()) * 1000))::bigint end,
    'seats', (select jsonb_agg(case when r.tokens[i] is not null then jsonb_build_object('name', r.names[i], 'dealt', r.dealt[i], 'done', r.done[i], 'away', r.away[i], 'gone', r.gone[i], 'ready', r.ready[i]) end order by i) from generate_series(1, 4) i),
    'seat', me - 1,
    -- One's own cards only, as they were last laid out.
    'cards', case when r.status = 'playing' and r.dealt[me] then to_jsonb(r.laid[13 * me - 12 : 13 * me]) end,
    'lapses', r.lapses[me], 'result', r.result, 'past', r.past,
    'book', (select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'n', 'hands', (e ->> 'h')::integer, 'net', (e ->> 'p')::integer, 'seat', array_position(r.tokens, (e ->> 't')::uuid) - 1, 'me', (e ->> 't')::uuid = p_token)
      order by (e ->> 'p')::integer desc, n), '[]') from jsonb_array_elements(r.book) with ordinality as x(e, n)),
    'says', private.heard(r.says), 'version', r.version)
  from (select case when p_token is not null then array_position(r.tokens, p_token) end as me) m
$$;

create or replace function private.binh_locked(p_id text) returns private.binh_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.binh_rooms;
begin
  select * into r from private.binh_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

-- Saves, and first settles when the next hand is due: as soon as two people are there for it.
create or replace function private.binh_save(r private.binh_rooms) returns private.binh_rooms
language plpgsql volatile set search_path = '' as $$
begin
  if r.status = 'between' then
    if (select count(*) from generate_series(1, 4) i where r.tokens[i] is not null and not r.away[i]) < 2 then r.next_at := null;
    elsif r.next_at is null then r.next_at := clock_timestamp() + interval '4 seconds'; end if;
  end if;
  update private.binh_rooms set (tokens, names, away, lapses, gone, status, hand, turn_at, next_at, dealt, done, ready, cards, laid, result, past, book, says, version)
    = (r.tokens, r.names, r.away, r.lapses, r.gone, r.status, r.hand, r.turn_at, r.next_at, r.dealt, r.done, r.ready, r.cards, r.laid, r.result, r.past, r.book, r.says, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

-- What thirteen cards win as they are dealt: a dragon of one suit, a dragon, six pairs, three flushes, three straights. Otherwise 0.
create or replace function private.binh_white(p_cards integer[]) returns integer
language plpgsql immutable set search_path = '' as $$
declare n integer[]; s integer[];
begin
  select array_agg((select count(*)::integer from unnest(p_cards) c where c / 4 = k) order by k) into n from generate_series(0, 12) k;
  select array_agg((select count(*)::integer from unnest(p_cards) c where c % 4 = k) order by k) into s from generate_series(0, 3) k;
  if 0 <> all (n) then return case when 13 = any (s) then 26 else 13 end; end if;
  if (select sum(x / 2) from unnest(n) x) = 6 then return 6; end if;
  if s <@ '{0,3,5,8,10,13}'::integer[] then return 6; end if;
  -- Three runs: two of five and one of three, each from its lowest card, where the ace (12) also stands below the two.
  if exists (
    select 1 from generate_series(-1, 8) a, generate_series(-1, 8) b, generate_series(-1, 10) c
    where a >= b and not exists (select 1 from generate_series(0, 12) k where n[k + 1] <>
      (case when k between a and a + 4 or (a = -1 and k = 12) then 1 else 0 end) + (case when k between b and b + 4 or (b = -1 and k = 12) then 1 else 0 end) + (case when k between c and c + 2 or (c = -1 and k = 12) then 1 else 0 end))
  ) then return 6; end if;
  return 0;
end $$;

-- What a row is worth when it wins. The kind is the leading part of poker_score.
create or replace function private.binh_worth(p_row integer, p_score integer) returns integer
language sql immutable set search_path = '' as $$
  select case p_row when 1 then case p_score / 371293 when 8 then 5 when 7 then 4 else 1 end
    when 2 then case p_score / 371293 when 8 then 10 when 7 then 8 when 6 then 2 else 1 end
    else case p_score / 371293 when 3 then 3 else 1 end end
$$;

-- What each seat wins or loses. `p_laid` holds 52 cards; seats that do not take part are skipped.
create or replace function private.binh_count(p_laid integer[], p_in boolean[]) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare s integer[] := array_fill(0, '{12}'); white integer[] := '{0,0,0,0}'; foul boolean[] := '{f,f,f,f}'; net integer[] := '{0,0,0,0}';
  i integer; j integer; k integer; o integer; x integer; y integer; total integer; plus integer; minus integer;
begin
  for i in 1..4 loop
    continue when not p_in[i];
    o := 13 * (i - 1);
    white[i] := private.binh_white(p_laid[o + 1 : o + 13]);
    s[3 * i - 2] := private.poker_score(p_laid[o + 1 : o + 5]); s[3 * i - 1] := private.poker_score(p_laid[o + 6 : o + 10]); s[3 * i] := private.poker_score(p_laid[o + 11 : o + 13]);
    foul[i] := white[i] = 0 and (s[3 * i - 2] < s[3 * i - 1] or s[3 * i - 1] < s[3 * i]);
  end loop;
  for i in 1..3 loop for j in i + 1 .. 4 loop
    continue when not (p_in[i] and p_in[j]);
    total := 0; plus := 0; minus := 0;
    if white[i] <> white[j] then total := case when white[i] > white[j] then white[i] else -white[j] end;
    elsif white[i] = 0 and not (foul[i] and foul[j]) then
      for k in 1..3 loop
        x := s[3 * (i - 1) + k]; y := s[3 * (j - 1) + k];
        if foul[j] or (not foul[i] and x > y) then total := total + private.binh_worth(k, x); plus := plus + 1;
        elsif foul[i] or x < y then total := total - private.binh_worth(k, y); minus := minus + 1; end if;
      end loop;
      if plus = 3 or minus = 3 then total := total * 2; end if;
    end if;
    net[i] := net[i] + total; net[j] := net[j] - total;
  end loop; end loop;
  return net;
end $$;

-- For people who are out of time: the strongest first row there is, then the strongest second one. That is never out of order.
create or replace function private.binh_auto(p_cards integer[]) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare rest integer[] := p_cards; five integer[]; laid integer[] := '{}'; k integer;
begin
  for k in 1..2 loop
    select array[a, b, c, d, e] into five
    from unnest(rest) a, unnest(rest) b, unnest(rest) c, unnest(rest) d, unnest(rest) e
    where a > b and b > c and c > d and d > e order by private.poker_score(array[a, b, c, d, e]) desc, a, b, c, d, e limit 1;
    laid := laid || five;
    rest := array(select x from unnest(rest) x where x <> all (five) order by x desc);
  end loop;
  return laid || rest;
end $$;

create or replace function private.binh_free(r private.binh_rooms, i integer) returns private.binh_rooms
language plpgsql immutable set search_path = '' as $$
begin
  r.tokens[i] := null; r.names[i] := ''; r.away[i] := false; r.lapses[i] := 0; r.gone[i] := false; r.ready[i] := false; r.dealt[i] := false; r.done[i] := false;
  return r;
end $$;

-- Everybody has laid out their cards, or their time is up.
create or replace function private.binh_finish(r private.binh_rooms) returns private.binh_rooms
language plpgsql volatile set search_path = '' as $$
declare i integer; net integer[]; auto boolean[] := '{f,f,f,f}';
begin
  for i in 1..4 loop
    if r.dealt[i] and not r.done[i] then
      auto[i] := true;
      r.laid := r.laid[1 : 13 * i - 13] || private.binh_auto(r.cards[13 * i - 12 : 13 * i]) || r.laid[13 * i + 1 : 52];
    end if;
  end loop;
  net := private.binh_count(r.laid, r.dealt);
  r.result := jsonb_build_object('net', to_jsonb(net), 'names', to_jsonb(r.names), 'auto', to_jsonb(auto),
    'laid', (select jsonb_agg(case when r.dealt[j] then to_jsonb(r.laid[13 * j - 12 : 13 * j]) end order by j) from generate_series(1, 4) j));
  for i in 1..4 loop
    continue when not r.dealt[i];
    if exists (select 1 from jsonb_array_elements(r.book) e where e ->> 't' = r.tokens[i]::text) then
      r.book := (select jsonb_agg(case when e ->> 't' = r.tokens[i]::text then e || jsonb_build_object('n', r.names[i], 'h', (e ->> 'h')::integer + 1, 'p', (e ->> 'p')::integer + net[i]) else e end order by n) from jsonb_array_elements(r.book) with ordinality as x(e, n));
    else r.book := r.book || jsonb_build_object('t', r.tokens[i], 'n', r.names[i], 'h', 1, 'p', net[i]); end if;
  end loop;
  r.past := (select jsonb_agg(e order by n) from jsonb_array_elements(jsonb_build_array(jsonb_build_object('hand', r.hand, 'net',
      (select jsonb_agg(jsonb_build_object('name', r.names[j], 'net', net[j]) order by net[j] desc, j) from generate_series(1, 4) j where r.dealt[j]))) || r.past)
    with ordinality as x(e, n) where n <= 10);
  r.status := 'between'; r.turn_at := null; r.ready := '{f,f,f,f}';
  -- The rows are turned over one after another, and then people want to look.
  r.next_at := clock_timestamp() + interval '30 seconds';
  for i in 1..4 loop if r.gone[i] then r := private.binh_free(r, i); end if; end loop;
  return r;
end $$;

create or replace function private.binh_deal(r private.binh_rooms) returns private.binh_rooms
language plpgsql volatile set search_path = '' as $$
declare deck integer[]; i integer; plain integer := 0;
begin
  select array_agg(r.tokens[j] is not null and not r.away[j] order by j) into r.dealt from generate_series(1, 4) j;
  if cardinality(array_positions(r.dealt, true)) < 2 then return r; end if;
  -- random() can be guessed from earlier values; this source cannot.
  deck := array(select c from generate_series(0, 51) c order by gen_random_uuid());
  r.hand := r.hand + 1; r.status := 'playing'; r.result := null; r.turn_at := clock_timestamp(); r.next_at := null; r.done := '{f,f,f,f}'; r.ready := '{f,f,f,f}';
  r.cards := array_fill(null::integer, '{52}');
  for i in 1..4 loop
    continue when not r.dealt[i];
    r.cards := r.cards[1 : 13 * i - 13] || array(select c from unnest(deck[13 * i - 12 : 13 * i]) c order by c desc) || r.cards[13 * i + 1 : 52];
    -- A hand that wins as dealt needs no laying out.
    r.done[i] := private.binh_white(r.cards[13 * i - 12 : 13 * i]) > 0;
    if not r.done[i] then plain := plain + 1; end if;
  end loop;
  r.laid := r.cards;
  -- With nobody left to compare with, laying out would be for nothing.
  if plain < 2 and true = any (r.done) then r := private.binh_finish(r); end if;
  return r;
end $$;

create or replace function public.binh_create(p_token uuid, p_turn integer, p_hints boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms;
begin
  if p_token is null or p_turn is null or p_turn not between 30 and 300 or p_hints is null then raise exception 'BAD_INPUT'; end if;
  delete from private.binh_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.binh_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.binh_rooms (id, turn_ms, hints) values ('7' || private.new_id(), p_turn * 1000, p_hints) returning * into r;
  return private.binh_view(r, p_token);
end $$;

create or replace function public.binh_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.binh_rooms;
begin
  select * into r from private.binh_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.binh_view(r, p_token);
end $$;

-- Sits down there or in the first free seat, and before the first hand also changes seats. During a hand one waits for the next.
create or replace function public.binh_join(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := array_position(r.tokens, p_token); want integer := p_seat + 1; called text := left(coalesce(p_name, ''), 24);
begin
  if p_token is null or want not between 1 and 4 then raise exception 'BAD_INPUT'; end if;
  if i is not null and (want is null or want = i or r.status <> 'waiting') then
    -- Back before the hand they left was over.
    if r.gone[i] then r.gone[i] := false; r := private.binh_save(r); end if;
    return private.binh_view(r, p_token);
  end if;
  if want is null then
    select s into want from generate_series(1, 4) s where r.tokens[s] is null order by s limit 1;
    -- A full table makes room by letting go of somebody who stopped answering.
    if want is null then select s into want from generate_series(1, 4) s where r.away[s] and r.lapses[s] > 1 and not (r.status = 'playing' and r.dealt[s]) limit 1; end if;
    if want is null then raise exception 'FOUR_FULL'; end if;
  elsif r.tokens[want] is not null then raise exception 'SEAT_TAKEN'; end if;
  if i is not null then called := r.names[i]; r := private.binh_free(r, i); end if;
  r := private.binh_free(r, want);
  r.tokens[want] := p_token; r.names[want] := called;
  return private.binh_view(private.binh_save(r), p_token);
end $$;

create or replace function public.binh_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id);
begin
  if p_token is null or p_token <> all (array_remove(r.tokens, null)) then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'waiting' then
    if cardinality(array_remove(r.tokens, null)) < 2 then raise exception 'BAD_INPUT'; end if;
    r := private.binh_save(private.binh_deal(r));
  end if;
  return private.binh_view(r, p_token);
end $$;

-- Hands in a layout, or takes it back (`p_done` false) while others are still at it. It must be the very cards that were dealt.
create or replace function public.binh_lay(p_id text, p_token uuid, p_hand integer, p_cards integer[], p_done boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.hand = p_hand and r.dealt[i] and private.binh_white(r.cards[13 * i - 12 : 13 * i]) = 0 then
    if p_done is null or p_cards is null or cardinality(p_cards) <> 13 or array(select c from unnest(p_cards) c order by c desc) <> r.cards[13 * i - 12 : 13 * i] then raise exception 'BAD_INPUT'; end if;
    r.laid := r.laid[1 : 13 * i - 13] || p_cards || r.laid[13 * i + 1 : 52];
    r.done[i] := p_done; r.lapses[i] := 0;
    if not exists (select 1 from generate_series(1, 4) j where r.dealt[j] and not r.done[j]) then r := private.binh_finish(r); end if;
    r := private.binh_save(r);
  end if;
  return private.binh_view(r, p_token);
end $$;

-- Does not want to look any longer. When nobody does, the next hand is dealt at once.
create or replace function public.binh_ready(p_id text, p_token uuid, p_hand integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'between' and r.hand = p_hand and not r.away[i] and not r.ready[i] then
    r.ready[i] := true;
    if not exists (select 1 from generate_series(1, 4) j where r.tokens[j] is not null and not r.away[j] and not r.ready[j]) then r := private.binh_deal(r); end if;
    r := private.binh_save(r);
  end if;
  return private.binh_view(r, p_token);
end $$;

-- The server has no clock of its own: anybody seated may say that the time is up. A moment is left for layouts on their way.
create or replace function public.binh_tick(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer;
begin
  if p_token is null or p_token <> all (array_remove(r.tokens, null)) then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and clock_timestamp() >= r.turn_at + (r.turn_ms + 1500) * interval '1 millisecond' then
    for i in 1..4 loop
      if r.dealt[i] and not r.done[i] then r.lapses[i] := r.lapses[i] + 1; r.away[i] := r.away[i] or r.lapses[i] > 1; end if;
    end loop;
    r := private.binh_save(private.binh_finish(r));
  elsif r.status = 'between' and clock_timestamp() >= r.next_at then r := private.binh_save(private.binh_deal(r)); end if;
  return private.binh_view(r, p_token);
end $$;

-- Rests from the next hand on, or comes back.
create or replace function public.binh_rest(p_id text, p_token uuid, p_away boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if p_away is null then raise exception 'BAD_INPUT'; end if;
  if r.away[i] <> p_away then r.away[i] := p_away; r.lapses[i] := 0; r.ready[i] := false; r := private.binh_save(r); end if;
  return private.binh_view(r, p_token);
end $$;

-- Leaving during a hand hands in the cards as the app lays them out, and still counts.
create or replace function public.binh_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is not null then
    if r.status = 'playing' and r.dealt[i] then
      r.gone[i] := true;
      if not r.done[i] then
        r.laid := r.laid[1 : 13 * i - 13] || private.binh_auto(r.cards[13 * i - 12 : 13 * i]) || r.laid[13 * i + 1 : 52]; r.done[i] := true;
        if not exists (select 1 from generate_series(1, 4) j where r.dealt[j] and not r.done[j]) then r := private.binh_finish(r); end if;
      end if;
    else r := private.binh_free(r, i); end if;
    r := private.binh_save(r);
  end if;
  return private.binh_view(r, p_token);
end $$;

-- As before, with rooms for Bài binh.
create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; q private.four_rooms; t private.poker_rooms; h private.horse_rooms; b private.binh_rooms; next jsonb;
begin
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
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

revoke all on private.binh_rooms from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.binh_create(uuid, integer, boolean), public.binh_state(text, uuid), public.binh_join(text, uuid, text, integer), public.binh_start(text, uuid), public.binh_lay(text, uuid, integer, integer[], boolean),
  public.binh_ready(text, uuid, integer), public.binh_tick(text, uuid), public.binh_rest(text, uuid, boolean), public.binh_leave(text, uuid) from public;
grant execute on function public.binh_create(uuid, integer, boolean), public.binh_state(text, uuid), public.binh_join(text, uuid, text, integer), public.binh_start(text, uuid), public.binh_lay(text, uuid, integer, integer[], boolean),
  public.binh_ready(text, uuid, integer), public.binh_tick(text, uuid), public.binh_rest(text, uuid, boolean), public.binh_leave(text, uuid) to anon, authenticated;
