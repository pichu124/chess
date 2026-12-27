-- Each room for Bài binh has its own points. They are kept as thirteen numbers, in the order of PAY in src/lib/binh.ts:
--  1 four of a kind and 2 a straight flush in the first row; 3 a full house, 4 four of a kind and 5 a straight flush in the second; 6 three of a kind in the last;
--  7 how often all three rows count, 8 the same for rows in the wrong order;
--  9 a dragon of one suit, 10 a dragon, 11 six pairs, 12 three flushes, 13 three straights.
-- `pay` holds for the hand being played or just over, `next_pay` from the next one on, so nobody can change what a hand is worth once it is dealt.
alter table private.binh_rooms add column if not exists pay integer[] not null default '{4,5,2,8,10,3,2,2,26,13,6,6,6}', add column if not exists next_pay integer[] not null default '{4,5,2,8,10,3,2,2,26,13,6,6,6}',
  -- Who changed it last, until it holds.
  add column if not exists pay_by text not null default '';

create or replace function private.binh_fair(p_pay integer[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(array_ndims(p_pay) = 1 and array_lower(p_pay, 1) = 1 and cardinality(p_pay) = 13 and array_position(p_pay, null) is null and 1 <= all (p_pay) and 99 >= all (p_pay) and p_pay[7] <= 3 and p_pay[8] <= 3, false)
$$;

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
    'lapses', r.lapses[me], 'result', r.result, 'pay', r.pay, 'nextPay', r.next_pay, 'payBy', r.pay_by, 'past', r.past,
    'book', (select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'n', 'hands', (e ->> 'h')::integer, 'net', (e ->> 'p')::integer, 'seat', array_position(r.tokens, (e ->> 't')::uuid) - 1, 'me', (e ->> 't')::uuid = p_token)
      order by (e ->> 'p')::integer desc, n), '[]') from jsonb_array_elements(r.book) with ordinality as x(e, n)),
    'says', private.heard(r.says), 'version', r.version)
  from (select case when p_token is not null then array_position(r.tokens, p_token) end as me) m
$$;

create or replace function private.binh_save(r private.binh_rooms) returns private.binh_rooms
language plpgsql volatile set search_path = '' as $$
begin
  if r.status = 'between' then
    if (select count(*) from generate_series(1, 4) i where r.tokens[i] is not null and not r.away[i]) < 2 then r.next_at := null;
    elsif r.next_at is null then r.next_at := clock_timestamp() + interval '4 seconds'; end if;
  end if;
  update private.binh_rooms set (tokens, names, away, lapses, gone, status, hand, turn_at, next_at, dealt, done, ready, cards, laid, result, past, book, says, pay, next_pay, pay_by, version)
    = (r.tokens, r.names, r.away, r.lapses, r.gone, r.status, r.hand, r.turn_at, r.next_at, r.dealt, r.done, r.ready, r.cards, r.laid, r.result, r.past, r.book, r.says, r.pay, r.next_pay, r.pay_by, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

-- As before, with the room's points. Of several hands that win as dealt, the one that pays most.
drop function if exists private.binh_white(integer[]), private.binh_worth(integer, integer), private.binh_count(integer[], boolean[]);
create or replace function private.binh_white(p_cards integer[], p_pay integer[]) returns integer
language plpgsql immutable set search_path = '' as $$
declare n integer[]; s integer[]; best integer := 0;
begin
  select array_agg((select count(*)::integer from unnest(p_cards) c where c / 4 = k) order by k) into n from generate_series(0, 12) k;
  select array_agg((select count(*)::integer from unnest(p_cards) c where c % 4 = k) order by k) into s from generate_series(0, 3) k;
  if 0 <> all (n) then best := case when 13 = any (s) then p_pay[9] else p_pay[10] end; end if;
  if (select sum(x / 2) from unnest(n) x) = 6 then best := greatest(best, p_pay[11]); end if;
  if s <@ '{0,3,5,8,10,13}'::integer[] then best := greatest(best, p_pay[12]); end if;
  -- Three runs: two of five and one of three, each from its lowest card, where the ace (12) also stands below the two.
  if exists (
    select 1 from generate_series(-1, 8) a, generate_series(-1, 8) b, generate_series(-1, 10) c
    where a >= b and not exists (select 1 from generate_series(0, 12) k where n[k + 1] <>
      (case when k between a and a + 4 or (a = -1 and k = 12) then 1 else 0 end) + (case when k between b and b + 4 or (b = -1 and k = 12) then 1 else 0 end) + (case when k between c and c + 2 or (c = -1 and k = 12) then 1 else 0 end))
  ) then best := greatest(best, p_pay[13]); end if;
  return best;
end $$;

create or replace function private.binh_worth(p_row integer, p_score integer, p_pay integer[]) returns integer
language sql immutable set search_path = '' as $$
  select case p_row when 1 then case p_score / 371293 when 8 then p_pay[2] when 7 then p_pay[1] else 1 end
    when 2 then case p_score / 371293 when 8 then p_pay[5] when 7 then p_pay[4] when 6 then p_pay[3] else 1 end
    else case p_score / 371293 when 3 then p_pay[6] else 1 end end
$$;

create or replace function private.binh_count(p_laid integer[], p_in boolean[], p_pay integer[]) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare s integer[] := array_fill(0, '{12}'); white integer[] := '{0,0,0,0}'; foul boolean[] := '{f,f,f,f}'; net integer[] := '{0,0,0,0}';
  i integer; j integer; k integer; o integer; x integer; y integer; total integer; plus integer; minus integer;
begin
  for i in 1..4 loop
    continue when not p_in[i];
    o := 13 * (i - 1);
    white[i] := private.binh_white(p_laid[o + 1 : o + 13], p_pay);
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
        if foul[j] or (not foul[i] and x > y) then total := total + private.binh_worth(k, x, p_pay); plus := plus + 1;
        elsif foul[i] or x < y then total := total - private.binh_worth(k, y, p_pay); minus := minus + 1; end if;
      end loop;
      if foul[i] or foul[j] then total := total * p_pay[8]; elsif plus = 3 or minus = 3 then total := total * p_pay[7]; end if;
    end if;
    net[i] := net[i] + total; net[j] := net[j] - total;
  end loop; end loop;
  return net;
end $$;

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
  net := private.binh_count(r.laid, r.dealt, r.pay);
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
  r.hand := r.hand + 1; r.status := 'playing'; r.result := null; r.pay := r.next_pay; r.pay_by := ''; r.turn_at := clock_timestamp(); r.next_at := null; r.done := '{f,f,f,f}'; r.ready := '{f,f,f,f}';
  r.cards := array_fill(null::integer, '{52}');
  for i in 1..4 loop
    continue when not r.dealt[i];
    r.cards := r.cards[1 : 13 * i - 13] || array(select c from unnest(deck[13 * i - 12 : 13 * i]) c order by c desc) || r.cards[13 * i + 1 : 52];
    -- A hand that wins as dealt needs no laying out.
    r.done[i] := private.binh_white(r.cards[13 * i - 12 : 13 * i], r.pay) > 0;
    if not r.done[i] then plain := plain + 1; end if;
  end loop;
  r.laid := r.cards;
  -- With nobody left to compare with, laying out would be for nothing.
  if plain < 2 and true = any (r.done) then r := private.binh_finish(r); end if;
  return r;
end $$;

-- Pages opened before this do not send any points, and get the usual ones.
drop function if exists public.binh_create(uuid, integer, boolean);
create or replace function public.binh_create(p_token uuid, p_turn integer, p_hints boolean, p_pay integer[] default '{4,5,2,8,10,3,2,2,26,13,6,6,6}') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms;
begin
  if p_token is null or p_turn is null or p_turn not between 30 and 300 or p_hints is null or not private.binh_fair(p_pay) then raise exception 'BAD_INPUT'; end if;
  delete from private.binh_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.binh_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.binh_rooms (id, turn_ms, hints, pay, next_pay) values ('7' || private.new_id(), p_turn * 1000, p_hints, p_pay, p_pay) returning * into r;
  return private.binh_view(r, p_token);
end $$;

create or replace function public.binh_lay(p_id text, p_token uuid, p_hand integer, p_cards integer[], p_done boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.hand = p_hand and r.dealt[i] and private.binh_white(r.cards[13 * i - 12 : 13 * i], r.pay) = 0 then
    if p_done is null or p_cards is null or cardinality(p_cards) <> 13 or array(select c from unnest(p_cards) c order by c desc) <> r.cards[13 * i - 12 : 13 * i] then raise exception 'BAD_INPUT'; end if;
    r.laid := r.laid[1 : 13 * i - 13] || p_cards || r.laid[13 * i + 1 : 52];
    r.done[i] := p_done; r.lapses[i] := 0;
    if not exists (select 1 from generate_series(1, 4) j where r.dealt[j] and not r.done[j]) then r := private.binh_finish(r); end if;
    r := private.binh_save(r);
  end if;
  return private.binh_view(r, p_token);
end $$;

-- Changes what wins how much: at once while nothing has been dealt, otherwise from the next hand on.
create or replace function public.binh_pay(p_id text, p_token uuid, p_pay integer[]) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  if not private.binh_fair(p_pay) then raise exception 'BAD_INPUT'; end if;
  if r.next_pay <> p_pay then
    r.next_pay := p_pay; r.pay_by := r.names[i];
    if r.status = 'waiting' then r.pay := p_pay; end if;
    r := private.binh_save(r);
  end if;
  return private.binh_view(r, p_token);
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.binh_create(uuid, integer, boolean, integer[]), public.binh_pay(text, uuid, integer[]) from public;
grant execute on function public.binh_create(uuid, integer, boolean, integer[]), public.binh_pay(text, uuid, integer[]) to anon, authenticated;
