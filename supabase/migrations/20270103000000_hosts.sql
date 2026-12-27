-- Every room has a host: whoever opened it. The host starts the game, changes the settings, and on leaving either closes
-- the room or hands it to somebody else. A room nobody joins closes by itself after five minutes.
-- One set of functions serves all six kinds of rooms. Apply after 20270102000000_ships.sql.
do $$
declare t text;
begin
  foreach t in array '{rooms,four_rooms,poker_rooms,horse_rooms,binh_rooms,ship_rooms}'::text[] loop
    execute format('alter table private.%I
      -- The host''s token, and when their browser last said it was there.
      add column if not exists owner uuid, add column if not exists owner_at timestamptz not null default now(),
      -- Since when nobody else has been here; null while there is company.
      add column if not exists alone_at timestamptz,
      add column if not exists shut boolean not null default false,
      -- New settings, by column, that wait until they can no longer change what is being played.
      add column if not exists setup jsonb', t);
  end loop;
end $$;
-- Pages opened before this do not know that the host has to start, so their games begin when the second person comes in.
alter table private.rooms add column if not exists hosted boolean not null default false;
alter table private.ship_rooms add column if not exists hosted boolean not null default false;

-- Rooms already open: the first person in them.
update private.rooms set owner = coalesce(white_token, black_token), alone_at = case when status = 'waiting' then now() end;
update private.four_rooms set owner = tokens[host + 1], alone_at = case when status = 'waiting' and cardinality(array_remove(tokens, null)) < 2 then now() end;
update private.poker_rooms set owner = (array_remove(tokens, null))[1], alone_at = case when status = 'waiting' and cardinality(array_remove(tokens, null)) < 2 then now() end;
update private.horse_rooms set owner = (array_remove(tokens, null))[1], alone_at = case when status = 'waiting' and cardinality(array_remove(tokens, null)) < 2 then now() end;
update private.binh_rooms set owner = (array_remove(tokens, null))[1], alone_at = case when status = 'waiting' and cardinality(array_remove(tokens, null)) < 2 then now() end;
update private.ship_rooms set owner = (array_remove(tokens, null))[1], alone_at = case when status = 'waiting' and cardinality(array_remove(tokens, null)) < 2 then now() end;

-- Runs before every change to a room, whichever function makes it.
create or replace function private.hosted() returns trigger
language plpgsql volatile set search_path = '' as $$
declare here uuid[]; was uuid[]; due boolean;
begin
  if tg_op = 'INSERT' then execute format('delete from private.%I where alone_at < now() - interval ''1 hour''', tg_table_name);
  elsif old.shut then raise exception 'ROOM_SHUT';
  elsif old.alone_at <= clock_timestamp() - interval '5 minutes' then raise exception 'ROOM_CLOSED';
  elsif new.shut then new.alone_at := clock_timestamp(); return new; end if;

  -- Who sits here now, and who did before. Somebody who left in the middle of a hand no longer counts.
  if tg_table_name = 'rooms' then
    here := array_remove(array[new.white_token, new.black_token], null);
    if tg_op = 'UPDATE' then
      was := array[old.white_token, old.black_token];
      if new.next_id is not null and old.next_id is null then update private.rooms set owner = new.owner where id = new.next_id; end if;
    end if;
  elsif tg_table_name in ('four_rooms', 'poker_rooms', 'binh_rooms') then
    here := array(select t from unnest(new.tokens, new.gone) with ordinality as x(t, g, n) where t is not null and not g order by n);
    if tg_op = 'UPDATE' then was := array(select t from unnest(old.tokens, old.gone) as x(t, g) where t is not null and not g); end if;
  else
    here := array_remove(new.tokens, null);
    if tg_op = 'UPDATE' then was := old.tokens; end if;
  end if;

  if new.owner is null then
    new.owner := here[1];
    if tg_table_name = 'four_rooms' then new.owner := new.tokens[new.host + 1]; end if;
  -- A host who went without saying who comes next. At some tables the host may also just be standing.
  elsif new.owner <> all (here) and cardinality(here) > 0 and (tg_table_name in ('rooms', 'four_rooms', 'ship_rooms') or new.owner = any (was)) then new.owner := here[1]; new.owner_at := clock_timestamp(); end if;
  if tg_table_name = 'four_rooms' then new.host := coalesce(array_position(new.tokens, new.owner) - 1, new.host); end if;

  new.alone_at := case when cardinality(here) = 0 or (new.status = 'waiting' and cardinality(here) < 2) then coalesce(new.alone_at, clock_timestamp()) end;

  if new.setup is not null then
    -- A finished race is still being shown with as many horses as it had.
    if tg_table_name = 'horse_rooms' then due := new.status = 'waiting' or new.game > old.game; else due := new.status <> 'playing'; end if;
    if due then new := jsonb_populate_record(new, new.setup); new.setup := null; end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array '{rooms,four_rooms,poker_rooms,horse_rooms,binh_rooms,ship_rooms}'::text[] loop
    execute format('drop trigger if exists hosted on private.%I', t);
    execute format('create trigger hosted before insert or update on private.%I for each row execute function private.hosted()', t);
  end loop;
end $$;

-- What everybody may know about the host. `p_here` has the tokens by seat. Every answer to a browser passes through here,
-- so this is also where a closed room says so.
create or replace function private.hosting(p_owner uuid, p_owner_at timestamptz, p_alone_at timestamptz, p_shut boolean, p_setup jsonb, p_here uuid[], p_token uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare alone integer := floor(extract(epoch from clock_timestamp() - p_alone_at) * 1000);
begin
  if p_shut then raise exception 'ROOM_SHUT'; end if;
  if alone >= 300000 then raise exception 'ROOM_CLOSED'; end if;
  return jsonb_build_object('host', array_position(p_here, p_owner) - 1, 'hosting', coalesce(p_owner = p_token, false),
    'hostAway', p_owner_at < clock_timestamp() - interval '90 seconds', 'closesMs', 300000 - alone, 'setup', p_setup);
end $$;

-- The views as they were, with that added.
alter function private.view(private.rooms, uuid) rename to seen;
create or replace function private.view(r private.rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$
  select private.seen(r, p_token) || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, array[r.white_token, r.black_token], p_token)
$$;
alter function private.four_view(private.four_rooms, uuid) rename to four_seen;
create or replace function private.four_view(r private.four_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$
  select private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token) || private.four_seen(r, p_token)
$$;
alter function private.poker_view(private.poker_rooms, uuid) rename to poker_seen;
-- `acts`: what was done on this street, for telling a raise from a 3-bet.
create or replace function private.poker_view(r private.poker_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$
  select private.poker_seen(r, p_token) || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token)
    || jsonb_build_object('acts', case when r.status = 'playing' then (select coalesce(jsonb_agg(e order by n), '[]') from jsonb_array_elements(r.acts) with ordinality as x(e, n) where (e ->> 3)::integer = cardinality(r.board)) else '[]' end)
$$;
alter function private.horse_view(private.horse_rooms, uuid) rename to horse_seen;
create or replace function private.horse_view(r private.horse_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$
  select private.horse_seen(r, p_token) || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token)
$$;
alter function private.binh_view(private.binh_rooms, uuid) rename to binh_seen;
create or replace function private.binh_view(r private.binh_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$
  select private.binh_seen(r, p_token) || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token)
$$;
alter function private.ship_view(private.ship_rooms, uuid) rename to ship_seen;
create or replace function private.ship_view(r private.ship_rooms, p_token uuid) returns jsonb language sql stable set search_path = '' as $$
  select private.ship_seen(r, p_token) || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token) || jsonb_build_object('shotMs', r.turn_ms)
$$;

-- As before, but gives back the row as it was stored: the trigger may have changed it.
create or replace function private.poker_save(r private.poker_rooms) returns private.poker_rooms
language plpgsql volatile set search_path = '' as $$
begin
  update private.poker_rooms set (tokens, names, stacks, away, lapses, idle_at, gone, status, hand, step, button, side, turn_at, next_at, board, deck, holes, dealt, live, bets, paid, level, raise_by, seen, did, result, past, book, says, acts, version)
    = (r.tokens, r.names, r.stacks, r.away, r.lapses, r.idle_at, r.gone, r.status, r.hand, r.step, r.button, r.side, r.turn_at, r.next_at, r.board, r.deck, r.holes, r.dealt, r.live, r.bets, r.paid, r.level, r.raise_by, r.seen, r.did, r.result, r.past, r.book, r.says, r.acts, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;

-- The table and the functions of a room by its code: 'rooms', 'view' for eight characters, 'poker_rooms', 'poker_view' for nine with a 5 in front.
create or replace function private.kind(p_id text) returns text language sql immutable set search_path = '' as $$
  select case when length(p_id) = 8 then '' when length(p_id) = 9 then (array['four_', 'poker_', 'horse_', 'binh_', 'ship_'])[position(left(p_id, 1) in '45678')] end
$$;

-- Holds a room for its host, and notes that the host is there. Anybody else is turned away.
create or replace function private.host_check(p_id text, p_token uuid) returns text
language plpgsql volatile set search_path = '' as $$
declare kind text := private.kind(p_id); host uuid; n integer := 0;
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if kind is not null then
    execute format('update private.%I set owner_at = clock_timestamp() where id = lower($1) returning owner', kind || 'rooms') into host using p_id;
    get diagnostics n = row_count;
  end if;
  if n = 0 then raise exception 'ROOM_NOT_FOUND'; end if;
  if host <> p_token then raise exception 'NOT_HOST'; end if;
  return kind;
end $$;

-- After a change made here: tells the browsers, and gives the room as this person may see it.
create or replace function private.host_told(p_id text, p_token uuid, p_view boolean default true) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare kind text := private.kind(p_id); v integer; answer jsonb;
begin
  execute format('update private.%I set version = version + 1 where id = lower($1) and not shut returning version', kind || 'rooms') into v using p_id;
  begin
    perform realtime.send(jsonb_build_object('version', v), 'changed', 'room:' || lower(p_id), false);
  exception when others then null;
  end;
  if p_view then execute format('select private.%I(r, $2) from private.%I r where id = lower($1)', kind || 'view', kind || 'rooms') into answer using p_id, p_token; end if;
  return answer;
end $$;

-- A browser of the host says every now and then that it is still open.
create or replace function public.host_here(p_id text, p_token uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin perform private.host_check(p_id, p_token); end $$;

create or replace function public.host_close(p_id text, p_token uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.host_check(p_id, p_token);
begin
  execute format('update private.%I set shut = true where id = lower($1)', kind || 'rooms') using p_id;
  perform private.host_told(p_id, p_token, false);
end $$;

-- Makes the person in that seat (from 0) the host, if somebody is there.
create or replace function private.host_seat(p_id text, p_seat integer) returns uuid
language plpgsql stable set search_path = '' as $$
declare kind text := private.kind(p_id); t uuid;
begin
  execute format('select %s from private.%I where id = lower($1)', case when kind = '' then '(array[white_token, black_token])[$2]'
    when kind in ('four_', 'poker_', 'binh_') then 'case when not gone[$2] then tokens[$2] end' else 'tokens[$2]' end, kind || 'rooms') into t using p_id, p_seat + 1;
  return t;
end $$;
create or replace function public.host_give(p_id text, p_token uuid, p_seat integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.host_check(p_id, p_token); heir uuid := private.host_seat(p_id, p_seat);
begin
  if heir is null then raise exception 'SEAT_EMPTY'; end if;
  execute format('update private.%I set owner = $2, owner_at = clock_timestamp() where id = lower($1)', kind || 'rooms') using p_id, heir;
  return private.host_told(p_id, p_token);
end $$;

-- When the host has not been heard of for a while, anybody seated may take over, so that a room never gets stuck.
create or replace function public.host_claim(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.kind(p_id); away boolean;
begin
  if p_token is null or kind is null then raise exception 'BAD_INPUT'; end if;
  execute format('select owner is null or owner_at < clock_timestamp() - interval ''90 seconds'' from private.%I where id = lower($1) for update', kind || 'rooms') into away using p_id;
  if away is null then raise exception 'ROOM_NOT_FOUND'; end if;
  if not exists (select 1 from generate_series(0, 7) i where private.host_seat(p_id, i) = p_token) then raise exception 'NOT_A_PLAYER'; end if;
  if not away then raise exception 'HOST_BACK'; end if;
  execute format('update private.%I set owner = $2, owner_at = clock_timestamp() where id = lower($1)', kind || 'rooms') using p_id, p_token;
  return private.host_told(p_id, p_token);
end $$;

-- New settings, all of them at once and named as in the create functions. What would change a game being played waits for the next one.
create or replace function public.host_set(p_id text, p_token uuid, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.host_check(p_id, p_token); turn integer := (p_set ->> 'turn')::integer; level integer := (p_set ->> 'level')::integer; next jsonb;
  base integer := (p_set ->> 'base')::integer; inc integer := (p_set ->> 'inc')::integer; start_ integer := (p_set ->> 'start')::integer; big_ integer := (p_set ->> 'big')::integer;
  r private.rooms; t private.poker_rooms; i integer; open_ boolean;
begin
  if kind = '' then
    if not coalesce(base between 30 and 10800 and inc between 0 and 180 and p_set ->> 'side' in ('w', 'b'), false) then raise exception 'BAD_INPUT'; end if;
    r := private.locked(p_id);
    if r.status = 'waiting' then
      if private.seat(r, p_token) <> p_set ->> 'side' then
        update private.rooms set white_token = black_token, black_token = white_token, white_name = black_name, black_name = white_name where id = r.id;
      end if;
      next := jsonb_build_object('base_ms', base * 1000, 'inc_ms', inc * 1000, 'white_ms', base * 1000, 'black_ms', base * 1000);
    end if;
  elsif kind = 'four_' then
    if not coalesce(turn between 10 and 600 and level between 1 and 3 and jsonb_typeof(p_set -> 'teams') = 'boolean', false) then raise exception 'BAD_INPUT'; end if;
    select status = 'waiting' into open_ from private.four_rooms where id = lower(p_id);
    if open_ then next := jsonb_build_object('turn_ms', turn * 1000, 'level', level, 'teams', p_set -> 'teams'); end if;
  elsif kind = 'poker_' then
    if not coalesce(big_ between 2 and 1000 and big_ % 2 = 0 and start_ between big_ * 10 and 100000 and turn between 10 and 120, false) then raise exception 'BAD_INPUT'; end if;
    t := private.poker_locked(p_id);
    -- Nobody has played yet, so everybody already seated gets the new stack.
    if t.status = 'waiting' and t.start <> start_ then
      for i in 1..8 loop if t.tokens[i] is not null then
        t.stacks[i] := start_; t.book := private.poker_note(t.book, t.tokens[i], t.names[i], start_ - t.start, 0, 0);
      end if; end loop;
      perform private.poker_save(t);
    end if;
    next := jsonb_build_object('start', start_, 'big', big_, 'turn_ms', turn * 1000);
  elsif kind = 'horse_' then
    if not coalesce(turn between 10 and 120 and level between 1 and 2 and (p_set ->> 'horses')::integer between 2 and 4, false) then raise exception 'BAD_INPUT'; end if;
    next := jsonb_build_object('turn_ms', turn * 1000, 'level', level, 'horses', (p_set ->> 'horses')::integer);
  elsif kind = 'binh_' then
    if not coalesce(turn between 30 and 300 and jsonb_typeof(p_set -> 'hints') = 'boolean', false) then raise exception 'BAD_INPUT'; end if;
    next := jsonb_build_object('turn_ms', turn * 1000, 'hints', p_set -> 'hints');
  else
    if not coalesce(turn between 15 and 120 and jsonb_typeof(p_set -> 'again') = 'boolean', false) then raise exception 'BAD_INPUT'; end if;
    next := jsonb_build_object('turn_ms', turn * 1000, 'again', p_set -> 'again');
  end if;
  if next is not null then execute format('update private.%I set setup = $2 where id = lower($1)', kind || 'rooms') using p_id, next; end if;
  return private.host_told(p_id, p_token);
end $$;

-- Rooms that are opened standing up: whoever opened them is the host all the same.
create or replace function private.host_new(p_room jsonb, p_token uuid) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare kind text := private.kind(p_room ->> 'id'); answer jsonb;
begin
  execute format('update private.%I set owner = $2 where id = $1', kind || 'rooms') using p_room ->> 'id', p_token;
  execute format('select private.%I(r, $2) from private.%I r where id = $1', kind || 'view', kind || 'rooms') into answer using p_room ->> 'id', p_token;
  return answer;
end $$;
alter function public.poker_create(uuid, text, integer, integer, integer, boolean) set schema private;
create or replace function public.poker_create(p_token uuid, p_name text, p_start integer, p_big integer, p_turn integer, p_sit boolean default true) returns jsonb
language sql volatile security definer set search_path = '' as $$ select private.host_new(private.poker_create(p_token, p_name, p_start, p_big, p_turn, p_sit), p_token) $$;
alter function public.horse_create(uuid, integer, integer, integer) set schema private;
create or replace function public.horse_create(p_token uuid, p_turn integer, p_level integer, p_horses integer) returns jsonb
language sql volatile security definer set search_path = '' as $$ select private.host_new(private.horse_create(p_token, p_turn, p_level, p_horses), p_token) $$;
alter function public.binh_create(uuid, integer, boolean, integer[]) set schema private;
create or replace function public.binh_create(p_token uuid, p_turn integer, p_hints boolean, p_pay integer[] default '{4,5,2,8,10,3,2,2,26,13,6,6,6}') returns jsonb
language sql volatile security definer set search_path = '' as $$ select private.host_new(private.binh_create(p_token, p_turn, p_hints, p_pay), p_token) $$;

-- Only the host deals the first hand, starts a race, seats a machine or changes the points. The games know nothing of hosts:
-- they ask for somebody seated, and a host may well be standing.
create or replace function private.host_hand(p_id text, p_token uuid) returns uuid
language plpgsql volatile set search_path = '' as $$
begin
  perform private.host_check(p_id, p_token);
  return coalesce((select p_token where exists (select 1 from generate_series(0, 7) i where private.host_seat(p_id, i) = p_token)), (select private.host_seat(p_id, i) from generate_series(0, 7) i where private.host_seat(p_id, i) is not null limit 1), p_token);
end $$;
create or replace function private.host_view(p_room jsonb, p_token uuid) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare kind text := private.kind(p_room ->> 'id'); answer jsonb;
begin
  execute format('select private.%I(r, $2) from private.%I r where id = $1', kind || 'view', kind || 'rooms') into answer using p_room ->> 'id', p_token;
  return answer;
end $$;
alter function public.poker_start(text, uuid) set schema private;
create or replace function public.poker_start(p_id text, p_token uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$ select private.host_view(private.poker_start(p_id, private.host_hand(p_id, p_token)), p_token) $$;
alter function public.binh_start(text, uuid) set schema private;
create or replace function public.binh_start(p_id text, p_token uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$ select private.host_view(private.binh_start(p_id, private.host_hand(p_id, p_token)), p_token) $$;
alter function public.horse_start(text, uuid) set schema private;
create or replace function public.horse_start(p_id text, p_token uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$ select private.host_view(private.horse_start(p_id, private.host_hand(p_id, p_token)), p_token) $$;
alter function public.horse_bot(text, uuid, integer, boolean) set schema private;
create or replace function public.horse_bot(p_id text, p_token uuid, p_seat integer, p_on boolean) returns jsonb
language sql volatile security definer set search_path = '' as $$ select private.host_view(private.horse_bot(p_id, private.host_hand(p_id, p_token), p_seat, p_on), p_token) $$;
alter function public.binh_pay(text, uuid, integer[]) set schema private;
create or replace function public.binh_pay(p_id text, p_token uuid, p_pay integer[]) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare who uuid := private.host_hand(p_id, p_token); v jsonb;
begin
  -- Nobody sits here yet, so there is nobody to act for.
  if not exists (select 1 from private.binh_rooms where id = lower(p_id) and who = any (tokens)) then
    if not private.binh_fair(p_pay) then raise exception 'BAD_INPUT'; end if;
    update private.binh_rooms set pay = p_pay, next_pay = p_pay where id = lower(p_id);
    return private.host_told(p_id, p_token);
  end if;
  v := private.binh_pay(p_id, who, p_pay);
  if who <> p_token then update private.binh_rooms set pay_by = 'Chủ phòng' where id = lower(p_id) and pay_by <> ''; end if;
  return private.host_view(v, p_token);
end $$;

-- Another game for four: the host of the last one is host again as soon as they are in.
alter function public.four_again(text, uuid) set schema private;
create or replace function public.four_again(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb := private.four_again(p_id, p_token);
begin
  if v ->> 'id' <> lower(p_id) and v ->> 'status' = 'waiting' and p_token = (select owner from private.four_rooms where id = lower(p_id)) then
    update private.four_rooms set owner = p_token, owner_at = clock_timestamp() where id = v ->> 'id';
    return private.host_told(v ->> 'id', p_token);
  end if;
  return v;
end $$;

-- Two at a board: with `p_hosted` the game waits for its host once both are in.
alter function public.create_room(uuid, text, integer, integer, text, text) set schema private;
create or replace function public.create_room(p_token uuid, p_name text, p_base integer, p_inc integer, p_color text, p_sport text default 'chess', p_hosted boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb := private.create_room(p_token, p_name, p_base, p_inc, p_color, p_sport);
begin
  if p_hosted then update private.rooms set hosted = true where id = v ->> 'id'; end if;
  return v;
end $$;
create or replace function public.join_room(p_id text, p_token uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms := private.locked(p_id);
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if private.seat(r, p_token) is null then
    if r.status <> 'waiting' then raise exception 'ROOM_FULL'; end if;
    if r.white_token is null then r.white_token := p_token; r.white_name := left(coalesce(p_name, ''), 24);
    elsif r.black_token is null then r.black_token := p_token; r.black_name := left(coalesce(p_name, ''), 24);
    else raise exception 'ROOM_FULL'; end if;
    if not r.hosted then r.status := 'playing'; end if;
    r := private.save(r);
  end if;
  return private.view(r, p_token);
end $$;
create or replace function public.room_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms;
begin
  perform private.host_check(p_id, p_token);
  r := private.locked(p_id);
  if r.status = 'waiting' then
    if r.white_token is null or r.black_token is null then raise exception 'BAD_INPUT'; end if;
    r.status := 'playing';
    r := private.save(r);
  end if;
  return private.view(r, p_token);
end $$;
-- Before the start only; afterwards one resigns.
create or replace function public.room_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms := private.locked(p_id); me text := private.seat(r, p_token);
begin
  if me is not null and r.status = 'waiting' then
    if me = 'w' then r.white_token := null; r.white_name := ''; else r.black_token := null; r.black_name := ''; end if;
    r := private.save(r);
  end if;
  return private.view(r, p_token);
end $$;

alter function public.ship_create(uuid, text, integer, boolean) set schema private;
create or replace function public.ship_create(p_token uuid, p_name text, p_turn integer, p_again boolean, p_hosted boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb := private.ship_create(p_token, p_name, p_turn, p_again);
begin
  if p_hosted then update private.ship_rooms set hosted = true where id = v ->> 'id'; end if;
  return v;
end $$;
-- As before, except that a hosted room goes on waiting.
create or replace function public.ship_join(p_id text, p_token uuid, p_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms := private.ship_locked(p_id); i integer; full_ boolean;
begin
  if p_token is null then raise exception 'BAD_INPUT'; end if;
  if array_position(r.tokens, p_token) is null then
    i := case when r.tokens[1] is null then 1 when r.tokens[2] is null then 2 end;
    if i is null then raise exception 'ROOM_FULL'; end if;
    r.tokens[i] := p_token; r.names[i] := left(coalesce(p_name, ''), 24); r.wins := '{0,0}'; r.lapses := '{0,0}'; full_ := r.tokens[3 - i] is not null;
    -- Somebody new after a finished round starts a new one; in a room that was waiting, the fleet already laid out stays.
    if r.status = 'over' then r := private.ship_round(r); end if;
    if full_ and not r.hosted then r.status := 'placing'; r.turn_at := clock_timestamp(); else r.status := 'waiting'; r.turn_at := null; end if;
    r := private.ship_save(r);
  end if;
  return private.ship_view(r, p_token);
end $$;
create or replace function public.ship_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.ship_rooms;
begin
  perform private.host_check(p_id, p_token);
  r := private.ship_locked(p_id);
  if r.status = 'waiting' then
    if r.tokens[1] is null or r.tokens[2] is null then raise exception 'BAD_INPUT'; end if;
    r.status := 'placing'; r.turn_at := clock_timestamp();
    r := private.ship_save(private.ship_begin(r));
  end if;
  return private.ship_view(r, p_token);
end $$;

-- Every hand of Bài binh, for looking back further than the last ten. All of it was open on the mat.
create table if not exists private.binh_hands (
  room text not null references private.binh_rooms (id) on delete cascade,
  hand integer not null,
  open jsonb not null,
  primary key (room, hand)
);
alter table private.binh_hands enable row level security;
create or replace function private.binh_keep() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  insert into private.binh_hands (room, hand, open)
    values (new.id, new.hand, jsonb_build_object('hand', new.hand, 'names', new.result -> 'names', 'net', new.result -> 'net', 'laid', new.result -> 'laid', 'pay', to_jsonb(new.pay))) on conflict do nothing;
  delete from private.binh_hands where room = new.id and hand <= new.hand - 500;
  return null;
end $$;
drop trigger if exists keep on private.binh_rooms;
create trigger keep after update on private.binh_rooms for each row when (new.status = 'between' and new.result is not null and old.result is distinct from new.result) execute function private.binh_keep();
-- Twenty hands before `p_before`, newest first.
create or replace function public.binh_past(p_id text, p_before integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(open order by hand desc), '[]') from (select hand, open from private.binh_hands where room = lower(p_id) and hand < p_before order by hand desc limit 20) h
$$;
-- The same for poker, and no more than the table heard at the time: who won how much, and with what if it was shown.
create or replace function public.poker_past(p_id text, p_before integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('hand', hand, 'won', (
      select jsonb_agg(jsonb_build_object('name', open -> 'result' -> 'names' ->> (n::integer - 1), 'amount', w::integer, 'kind', case when open -> 'result' -> 'shown' ? (n - 1)::text then
        private.poker_score(array(select c::integer from jsonb_array_elements_text((open -> 'result' -> 'shown' -> (n - 1)::text) || (open -> 'board')) c)) / 371293 end) order by w::integer desc)
      from jsonb_array_elements_text(open -> 'result' -> 'won') with ordinality as x(w, n) where w::integer > 0)) order by hand desc), '[]')
  from (select hand, open from private.poker_hands where room = lower(p_id) and hand < p_before order by hand desc limit 30) h
$$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['host_here(text, uuid)', 'host_close(text, uuid)', 'host_give(text, uuid, integer)', 'host_claim(text, uuid)', 'host_set(text, uuid, jsonb)',
    'poker_create(uuid, text, integer, integer, integer, boolean)', 'horse_create(uuid, integer, integer, integer)', 'binh_create(uuid, integer, boolean, integer[])',
    'poker_start(text, uuid)', 'binh_start(text, uuid)', 'horse_start(text, uuid)', 'horse_bot(text, uuid, integer, boolean)', 'binh_pay(text, uuid, integer[])', 'four_again(text, uuid)',
    'create_room(uuid, text, integer, integer, text, text, boolean)', 'room_start(text, uuid)', 'room_leave(text, uuid)', 'ship_create(uuid, text, integer, boolean, boolean)', 'ship_start(text, uuid)',
    'binh_past(text, integer)', 'poker_past(text, integer)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
