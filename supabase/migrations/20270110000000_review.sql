-- What a review of the whole app turned up on the server.

-- A browser can send an array whose numbering does not start at 1. Cutting rows out of such an array gave away other hands.
create or replace function public.binh_lay(p_id text, p_token uuid, p_hand integer, p_cards integer[], p_done boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.binh_rooms := private.binh_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is null then raise exception 'NOT_A_PLAYER'; end if;
  -- Whoever has left the hand cannot take it up again without coming back first.
  if r.gone[i] then return private.binh_view(r, p_token); end if;
  if r.status = 'playing' and r.hand = p_hand and r.dealt[i] and private.binh_white(r.cards[13 * i - 12 : 13 * i], r.pay) = 0 then
    if p_done is null or p_cards is null or cardinality(p_cards) <> 13 or array_ndims(p_cards) <> 1 or array_lower(p_cards, 1) <> 1 or array(select c from unnest(p_cards) c order by c desc) <> r.cards[13 * i - 12 : 13 * i] then raise exception 'BAD_INPUT'; end if;
    r.laid := r.laid[1 : 13 * i - 13] || p_cards || r.laid[13 * i + 1 : 52];
    r.done[i] := p_done; r.lapses[i] := 0;
    if not exists (select 1 from generate_series(1, 4) j where r.dealt[j] and not r.done[j]) then r := private.binh_finish(r); end if;
    r := private.binh_save(r);
  end if;
  return private.binh_view(r, p_token);
end $function$;

create or replace function public.crab_bet(p_id text, p_token uuid, p_round integer, p_bets integer[], p_done boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.crab_rooms := private.crab_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end; a integer;
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if p_done is null or coalesce(cardinality(p_bets), 0) <> 6 or array_ndims(p_bets) <> 1 or array_lower(p_bets, 1) <> 1 or exists (select 1 from unnest(p_bets) b where b is null or b < 0 or b > r.most) or (select sum(b) from unnest(p_bets) b) > r.most then raise exception 'BAD_INPUT'; end if;
  if r.status <> 'playing' or r.round is distinct from p_round or r.banker = me or r.ready[me] or clock_timestamp() > r.due_at + interval '600 milliseconds' then return private.crab_view(r, p_token); end if;
  for a in 1..6 loop r.bets[(me - 1) * 6 + a] := p_bets[a]; end loop;
  r.ready[me] := p_done; r.away[me] := false; r.lapses[me] := 0;
  return private.crab_view(private.crab_save(r), p_token);
end $function$;

-- Without a token nobody leaves; before, the first empty stable or machine went.
create or replace function public.horse_leave(p_id text, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.horse_rooms := private.horse_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is not null then
    r.tokens[i] := null; r.names[i] := ''; r.away[i] := false; r.lapses[i] := 0; r.wins[i] := 0; r.bots[i] := r.status = 'playing';
    r := private.horse_save(r);
  end if;
  return private.horse_view(r, p_token);
end $function$;

-- Votes for somebody who has just left are free again, and so is theirs, before the village is counted.
create or replace function public.wolf_leave(p_id text, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.wolf_rooms := private.wolf_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is not null then
    r.tokens[i] := null; r.wins[i] := 0;
    if r.status = 'playing' and r.plays[i] then
      if r.alive[i] then
        r.alive[i] := false;
        if r.phase = 'vote' then r.picks[i] := 0; r.picks := array_replace(r.picks, i, 0); end if;
        r := private.wolf_note(r, jsonb_build_object('t', 'left', 'at', i - 1, 'role', r.cast_[i]));
        -- While a hunter aims, the count waits for the shot.
        if r.phase <> 'hunter' then r := private.wolf_settle(private.wolf_won(r)); end if;
      elsif r.phase = 'hunter' and r.shooter = i then r := private.wolf_close(r); end if;
    else r.names[i] := ''; end if;
    r := private.wolf_save(r);
  end if;
  return private.wolf_view(r, p_token);
end $function$;

-- Somebody who left in the middle of a hand watches from then on; their cards still count. `left` offers the way back.
create or replace function private.binh_seen(r private.binh_rooms, p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'hints', r.hints, 'status', r.status, 'hand', r.hand,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    'nextMs', case when r.next_at is not null then greatest(0, ceil(extract(epoch from r.next_at - clock_timestamp()) * 1000))::bigint end,
    'seats', (select jsonb_agg(case when r.tokens[i] is not null then jsonb_build_object('name', r.names[i], 'dealt', r.dealt[i], 'done', r.done[i], 'away', r.away[i], 'gone', r.gone[i], 'ready', r.ready[i]) end order by i) from generate_series(1, 4) i),
    'seat', me - 1, 'left', coalesce(p_token is not null and r.gone[array_position(r.tokens, p_token)], false),
    -- One's own cards only, as they were last laid out.
    'cards', case when r.status = 'playing' and r.dealt[me] then to_jsonb(r.laid[13 * me - 12 : 13 * me]) end,
    'lapses', r.lapses[me], 'result', r.result, 'pay', r.pay, 'nextPay', r.next_pay, 'payBy', r.pay_by, 'past', r.past,
    'book', (select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'n', 'hands', (e ->> 'h')::integer, 'net', (e ->> 'p')::integer, 'seat', array_position(r.tokens, (e ->> 't')::uuid) - 1, 'me', (e ->> 't')::uuid = p_token)
      order by (e ->> 'p')::integer desc, n), '[]') from jsonb_array_elements(r.book) with ordinality as x(e, n)),
    'says', private.heard(r.says), 'version', r.version)
  from (select case when p_token is not null and not r.gone[array_position(r.tokens, p_token)] then array_position(r.tokens, p_token) end as me) m
$function$;

-- Poker: the big blind goes round the table, and the small blind and the button follow behind it, so that nobody pays it twice running when people come and go.
alter table private.poker_rooms add column blind integer not null default 0;
create or replace function private.poker_save(r private.poker_rooms)
 RETURNS private.poker_rooms
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  update private.poker_rooms set (tokens, names, stacks, away, lapses, idle_at, gone, status, hand, step, button, blind, side, turn_at, next_at, board, deck, holes, dealt, live, bets, paid, level, raise_by, seen, did, result, past, book, says, acts, version)
    = (r.tokens, r.names, r.stacks, r.away, r.lapses, r.idle_at, r.gone, r.status, r.hand, r.step, r.button, r.blind, r.side, r.turn_at, r.next_at, r.board, r.deck, r.holes, r.dealt, r.live, r.bets, r.paid, r.level, r.raise_by, r.seen, r.did, r.result, r.past, r.book, r.says, r.acts, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $function$;
create function private.poker_before(flags boolean[], p_from integer) returns integer language sql immutable set search_path = '' as $$
  select i from (select (p_from - 1 - n + 8) % 8 + 1 as i, n from generate_series(1, 8) n) x where flags[i] order by n limit 1
$$;
create or replace function private.poker_deal(r private.poker_rooms)
 RETURNS private.poker_rooms
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare ready boolean[] := private.poker_ready(r); low integer; high integer; i integer; at integer := 1;
begin
  if private.poker_count(ready) < 2 then return r; end if;
  r.hand := r.hand + 1; r.step := 0; r.status := 'playing'; r.result := null; r.board := '{}'; r.acts := '[]';
  r.dealt := ready; r.live := ready; r.holes := array_fill(null::integer, '{16}');
  r.bets := array_fill(0, '{8}'); r.paid := array_fill(0, '{8}'); r.seen := array_fill(null::integer, '{8}'); r.did := array_fill(null::text, '{8}');
  if r.blind = 0 then
    -- The first hand. With two people the dealer posts the small blind and acts first.
    r.button := private.poker_next(ready, r.button);
    low := case when private.poker_count(ready) = 2 then r.button else private.poker_next(ready, r.button) end;
    high := private.poker_next(ready, low);
  else
    high := private.poker_next(ready, r.blind); low := private.poker_before(ready, high);
    r.button := case when private.poker_count(ready) = 2 then low else private.poker_before(ready, low) end;
  end if;
  r.blind := high;
  -- random() can be guessed from earlier values; this source cannot.
  r.deck := array(select c from generate_series(0, 51) c order by gen_random_uuid());
  for i in 1..8 loop
    if ready[i] then
      r.holes[2 * i - 1] := r.deck[at]; r.holes[2 * i] := r.deck[at + 1]; at := at + 2;
      r.book := private.poker_note(r.book, r.tokens[i], r.names[i], 0, 0, 1);
    end if;
  end loop;
  r.deck := r.deck[at : 52];
  r := private.poker_put(r, low, r.big / 2); r := private.poker_put(r, high, r.big);
  r.did[low] := case when r.stacks[low] = 0 then 'allin' else 'small' end; r.did[high] := case when r.stacks[high] = 0 then 'allin' else 'big' end;
  r.acts := private.poker_did(r, low); r.acts := private.poker_did(r, high);
  r.level := r.big; r.raise_by := r.big; r.side := high;
  return private.poker_advance(r);
end $function$;

-- Who sat where when a game ended. Seats change hands afterwards; the result stays with those who played.
alter table private.horse_rooms add column who uuid[], add column called text[];
alter table private.land_rooms add column who uuid[], add column called text[];
create function private.ended() returns trigger language plpgsql set search_path = '' as $$
begin
  new.who := new.tokens; new.called := new.names;
  return new;
end $$;
create trigger ended before update on private.horse_rooms for each row when (new.status = 'over' and old.status <> 'over') execute function private.ended();
create trigger ended before update on private.land_rooms for each row when (new.status = 'over' and old.status <> 'over') execute function private.ended();
create function private.finish(p_status text, p_who uuid[], p_called text[], p_token uuid) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('finish', case when p_status = 'over' and p_who is not null then jsonb_build_object('names', to_jsonb(p_called), 'seat', case when p_token is not null then array_position(p_who, p_token) - 1 end) end)
$$;

-- Where the people at a table find each other to talk. Only they are told: with the code of the room alone, which everybody with the link knows, a stranger could listen in.
create table private.salt (value uuid not null default gen_random_uuid());
insert into private.salt default values;
alter table private.salt enable row level security;
create function private.talk(p_id text) returns text language sql stable set search_path = '' as $$
  select left(encode(sha256(convert_to(value || ' voice ' || p_id, 'utf8')), 'hex'), 32) from private.salt
$$;
create function private.voiced(p_id text, p_room jsonb) returns jsonb language sql stable set search_path = '' as $$
  select p_room || jsonb_build_object('voice', case when p_room ->> 'seat' is not null then private.talk(p_id) end)
$$;
alter function private.uno_view(private.uno_rooms, uuid) rename to uno_inside;
alter function private.crab_view(private.crab_rooms, uuid) rename to crab_inside;
create or replace function private.binh_view(r private.binh_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.binh_inside(r, p_token) || private.door(r.id, r.door, r.hush, p_token)) $$;
create or replace function private.four_view(r private.four_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.four_inside(r, p_token) || private.door(r.id, r.door, r.hush, p_token)) || jsonb_build_object('nextVoice', case when r.next_id is not null and private.four_seat(r, p_token) is not null then private.talk(r.next_id) end) $$;
create or replace function private.horse_view(r private.horse_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.horse_inside(r, p_token) || private.door(r.id, r.door, r.hush, p_token) || private.finish(r.status, r.who, r.called, p_token)) $$;
create or replace function private.land_view(r private.land_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.land_inside(r, p_token) || private.door(r.id, r.door, r.hush, p_token) || private.finish(r.status, r.who, r.called, p_token)) $$;
create or replace function private.poker_view(r private.poker_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.poker_inside(r, p_token) || private.door(r.id, r.door, r.hush, p_token)) $$;
create or replace function private.ship_view(r private.ship_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.ship_inside(r, p_token) || private.door(r.id, r.door, r.hush, p_token)) $$;
create or replace function private.wolf_view(r private.wolf_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.wolf_inside(r, p_token) || private.door(r.id, r.door, r.hush, p_token)) $$;
create or replace function private.uno_view(r private.uno_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.uno_inside(r, p_token)) $$;
create or replace function private.crab_view(r private.crab_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$ select private.voiced(r.id, private.crab_inside(r, p_token)) $$;

-- Turns down everybody who waits, for when strangers have the link.
create function public.host_refuse(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.host_check(p_id, p_token);
  update private.asks set state = 'no', at = clock_timestamp() where room = lower(p_id) and state = 'wait';
  return private.host_told(p_id, p_token);
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.host_refuse(text, uuid) from public;
grant execute on function public.host_refuse(text, uuid) to anon, authenticated;
