-- One link for everybody: whoever opens a room watches, and the host says who may sit down. The host can also switch the
-- voice of the whole room off. Serves all eight kinds of rooms. Apply after 20270106000000_wolves.sql.

-- Who asked to play, and what the host said. A yes holds for as long as the room is there.
create table if not exists private.asks (
  room text not null,
  token uuid not null,
  -- What browsers call this request: a token is known only to its owner.
  n bigint generated always as identity unique,
  name text not null default '',
  -- The seat wanted, from 0; null for any.
  seat integer,
  state text not null default 'wait' check (state in ('wait', 'yes', 'no')),
  -- When the person last said that they still want to, or when they were turned down.
  at timestamptz not null default clock_timestamp(),
  primary key (room, token)
);
create index if not exists asks_at on private.asks (at);
alter table private.asks enable row level security;

-- What everybody may know about it: `asks` are the people waiting, `asked` is how it stands with this person.
create or replace function private.door(p_id text, p_door boolean, p_hush boolean, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('door', p_door, 'hush', p_hush,
    'asks', case when p_door then (select coalesce(jsonb_agg(jsonb_build_object('n', n, 'name', name, 'seat', seat, 'mine', token is not distinct from p_token) order by n), '[]')
      from private.asks where room = p_id and state = 'wait' and at > clock_timestamp() - interval '5 minutes') else '[]' end,
    'asked', case when p_door then (select jsonb_build_object('state', state, 'seat', seat, 'waitMs', greatest(0, 60000 - floor(extract(epoch from clock_timestamp() - at) * 1000)::integer))
      from private.asks where room = p_id and token = p_token and case state when 'yes' then true when 'no' then at > clock_timestamp() - interval '1 minute' else at > clock_timestamp() - interval '5 minutes' end) end)
$$;

-- The rooms get their two switches, and the views tell of them. Pages from before this know nothing of asking,
-- so the rooms they open stay free for everybody.
do $$
declare kind text;
begin
  foreach kind in array array['', 'four_', 'poker_', 'horse_', 'binh_', 'ship_', 'land_', 'wolf_'] loop
    execute format('alter table private.%I add column if not exists door boolean not null default false, add column if not exists hush boolean not null default false', kind || 'rooms');
    execute format('alter function private.%I(private.%I, uuid) rename to %I', kind || 'view', kind || 'rooms', kind || 'inside');
    execute format('create function private.%I(r private.%I, p_token uuid) returns jsonb language sql stable set search_path = '''' as $f$ select private.%I(r, p_token) || private.door(r.id, r.door, r.hush, p_token) $f$',
      kind || 'view', kind || 'rooms', kind || 'inside');
  end loop;
end $$;

create or replace function private.door_yes(p_id text, p_token uuid) returns void
language sql volatile set search_path = '' as $$
  insert into private.asks (room, token, state) values (lower(p_id), p_token, 'yes') on conflict (room, token) do update set state = 'yes', at = clock_timestamp()
$$;
create or replace function private.door_open(p_id text, p_token uuid) returns boolean
language plpgsql stable set search_path = '' as $$
declare kind text := private.kind(p_id); free boolean;
begin
  if kind is null then return true; end if;
  execute format('select not door or owner is not distinct from $2 from private.%I where id = lower($1)', kind || 'rooms') into free using p_id, p_token;
  return coalesce(free, true) or exists (select 1 from private.asks where room = lower(p_id) and token = p_token and state = 'yes')
    or exists (select 1 from generate_series(0, 11) i where private.host_seat(p_id, i) = p_token);
end $$;

-- Every way in goes through the door. Whoever got in once may come back without asking.
do $$
declare kind text; name text; seated boolean;
begin
  foreach kind in array array['', 'four_', 'poker_', 'horse_', 'binh_', 'ship_', 'land_', 'wolf_'] loop
    name := case kind when '' then 'join_room' else kind || 'join' end; seated := kind not in ('', 'four_', 'ship_');
    execute format('alter function public.%I(text, uuid, text%s) set schema private', name, case when seated then ', integer' else '' end);
    execute format('create function public.%I(p_id text, p_token uuid, p_name text%s) returns jsonb language plpgsql volatile security definer set search_path = '''' as $f$
declare v jsonb;
begin
  if p_token is not null and not private.door_open(p_id, p_token) then raise exception ''ASK_FIRST''; end if;
  v := private.%I(p_id, p_token, p_name%s);
  perform private.door_yes(p_id, p_token);
  return private.host_view(v, p_token);
end $f$', name, case when seated then ', p_seat integer default null' else '' end, name, case when seated then ', p_seat' else '' end);
    execute format('revoke execute on function public.%I(text, uuid, text%s) from public', name, case when seated then ', integer' else '' end);
    execute format('grant execute on function public.%I(text, uuid, text%s) to anon, authenticated', name, case when seated then ', integer' else '' end);
  end loop;
end $$;

-- Asks to play, or says that one still wants to. A request that is not renewed is forgotten after five minutes.
create or replace function public.seat_ask(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.kind(p_id); a private.asks; called text := left(coalesce(p_name, ''), 24); found_ boolean; new_ boolean;
begin
  if p_token is null or p_seat not between 0 and 11 then raise exception 'BAD_INPUT'; end if;
  if kind is null then raise exception 'ROOM_NOT_FOUND'; end if;
  -- One at a time for each room.
  execute format('select true from private.%I where id = lower($1) for update', kind || 'rooms') into found_ using p_id;
  if found_ is null then raise exception 'ROOM_NOT_FOUND'; end if;
  if private.door_open(p_id, p_token) then return private.host_view(jsonb_build_object('id', lower(p_id)), p_token); end if;
  select * into a from private.asks where room = lower(p_id) and token = p_token;
  if a.state = 'no' and a.at > clock_timestamp() - interval '1 minute' then raise exception 'ASK_LATER'; end if;
  new_ := a.state is distinct from 'wait' or a.at < clock_timestamp() - interval '5 minutes';
  if new_ then
    delete from private.asks where at < now() - interval '30 days' or (room = lower(p_id) and token = p_token);
    if (select count(*) from private.asks where room = lower(p_id) and state = 'wait' and at > clock_timestamp() - interval '5 minutes') >= 20 then raise exception 'ASK_MANY'; end if;
    insert into private.asks (room, token, name, seat) values (lower(p_id), p_token, called, p_seat);
    -- The host has at least two minutes to answer before an empty room closes.
    execute format('update private.%I set alone_at = greatest(alone_at, clock_timestamp() - interval ''3 minutes'') where id = lower($1) and alone_at is not null', kind || 'rooms') using p_id;
  else
    update private.asks set at = clock_timestamp(), name = called, seat = p_seat where room = lower(p_id) and token = p_token;
    if a.seat is not distinct from p_seat and a.name = called then return private.host_view(jsonb_build_object('id', lower(p_id)), p_token); end if;
  end if;
  return private.host_told(p_id, p_token);
end $$;
create or replace function public.seat_unask(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_token is null or private.kind(p_id) is null then raise exception 'BAD_INPUT'; end if;
  delete from private.asks where room = lower(p_id) and token = p_token and state = 'wait';
  if found then return private.host_told(p_id, p_token); end if;
  return private.host_view(jsonb_build_object('id', lower(p_id)), p_token);
end $$;

-- The host's answer. The person's own browser then takes the seat, so nobody is seated who has gone away meanwhile.
create or replace function public.host_answer(p_id text, p_token uuid, p_n bigint, p_yes boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.host_check(p_id, p_token);
  if p_yes is null then raise exception 'BAD_INPUT'; end if;
  update private.asks set state = case when p_yes then 'yes' else 'no' end, at = clock_timestamp() where room = lower(p_id) and n = p_n and state = 'wait';
  if not found then raise exception 'ASK_GONE'; end if;
  return private.host_told(p_id, p_token);
end $$;
-- Whether people have to ask. Those already here never do, and those waiting when it is switched off may all come in.
create or replace function public.host_door(p_id text, p_token uuid, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.host_check(p_id, p_token);
begin
  if p_on is null then raise exception 'BAD_INPUT'; end if;
  execute format('update private.%I set door = $2 where id = lower($1)', kind || 'rooms') using p_id, p_on;
  perform private.door_yes(p_id, t) from (select p_token as t union select private.host_seat(p_id, i) from generate_series(0, 11) i) x where t is not null;
  if not p_on then update private.asks set state = 'yes', at = clock_timestamp() where room = lower(p_id) and state = 'wait' and at > clock_timestamp() - interval '5 minutes'; end if;
  return private.host_told(p_id, p_token);
end $$;
-- Voice for the whole room, off or on. Browsers leave the talk when it is off and never join by themselves.
create or replace function public.host_hush(p_id text, p_token uuid, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.host_check(p_id, p_token);
begin
  if p_on is null then raise exception 'BAD_INPUT'; end if;
  execute format('update private.%I set hush = $2 where id = lower($1)', kind || 'rooms') using p_id, p_on;
  return private.host_told(p_id, p_token);
end $$;

-- The next game of the same people goes on with the same door, the same silence and the same guests.
create or replace function private.door_next() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  insert into private.asks (room, token, state) select new.next_id, token, 'yes' from private.asks where room = new.id and state = 'yes' on conflict do nothing;
  execute format('update private.%I set door = $2, hush = $3 where id = $1', tg_table_name) using new.next_id, new.door, new.hush;
  return null;
end $$;
drop trigger if exists door_next on private.rooms;
create trigger door_next after update on private.rooms for each row when (new.next_id is not null and old.next_id is null) execute function private.door_next();
drop trigger if exists door_next on private.four_rooms;
create trigger door_next after update on private.four_rooms for each row when (new.next_id is not null and old.next_id is null) execute function private.door_next();
-- As before, but the answer already knows of the door taken over just now.
create or replace function public.four_again(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb := private.four_again(p_id, p_token);
begin
  if v ->> 'id' <> lower(p_id) and v ->> 'status' = 'waiting' and p_token = (select owner from private.four_rooms where id = lower(p_id)) then
    update private.four_rooms set owner = p_token, owner_at = clock_timestamp() where id = v ->> 'id';
    return private.host_told(v ->> 'id', p_token);
  end if;
  return private.host_view(v, p_token);
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['seat_ask(text, uuid, text, integer)', 'seat_unask(text, uuid)', 'host_answer(text, uuid, bigint, boolean)', 'host_door(text, uuid, boolean)', 'host_hush(text, uuid, boolean)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
