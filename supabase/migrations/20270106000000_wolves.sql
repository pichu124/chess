-- Rooms for Ma sói, four to twelve people. The server is the moderator: it deals the roles, runs night and day, and tells
-- every browser only what that person may know. Apply after 20270105000000_binh_aces.sql.
-- Seats count from 1 in here and from 0 in what the browser gets. Roles: 1 wolf, 2 seer, 3 guard, 4 witch, 5 hunter, 6 villager.
create table if not exists private.wolf_rooms (
  id text primary key,
  -- How long a day's talk may take.
  turn_ms integer not null,
  -- How many wolves, 0 for as many as suit the company.
  wolves integer not null default 0,
  -- Which special roles take part: 1 seer, 2 guard, 4 witch, 8 hunter, added up.
  roles integer not null default 15,
  tokens uuid[] not null default array_fill(null::uuid, '{12}'),
  names text[] not null default array_fill(''::text, '{12}'),
  wins integer[] not null default array_fill(0, '{12}'),
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'over')),
  game integer not null default 0,
  plays boolean[] not null default array_fill(false, '{12}'),
  cast_ integer[] not null default array_fill(0, '{12}'),
  alive boolean[] not null default array_fill(false, '{12}'),
  -- night: wolves, seer and guard; witch; day: talk; vote; verdict: a moment to take it in; hunter: a last shot.
  phase text not null default 'night',
  day integer not null default 0,
  step integer not null default 0,
  turn_at timestamptz,
  limit_ms integer not null default 0,
  -- What everybody chose in this phase: a seat, 13 for nobody, 0 for nothing yet. By day 1 for ready to vote.
  picks integer[] not null default array_fill(0, '{12}'),
  victim integer not null default 0,
  guarded integer not null default 0,
  heal boolean not null default true,
  poison boolean not null default true,
  shooter integer not null default 0,
  -- What comes after the hunter's shot: 'day' or 'night'.
  after_ text not null default 'day',
  -- Everything that happened. Entries with `who` are for these seats (from 0) alone until the game is over.
  story jsonb not null default '[]',
  result jsonb,
  says jsonb not null default '[]',
  version integer not null default 0,
  created_at timestamptz not null default now(),
  owner uuid, owner_at timestamptz not null default now(), alone_at timestamptz, shut boolean not null default false, setup jsonb
);
create index if not exists wolf_rooms_created_at on private.wolf_rooms (created_at);
alter table private.wolf_rooms enable row level security;

-- What somebody may see ---------------------------------------------------------------------------------------------------

create or replace function private.wolf_view(r private.wolf_rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'turnMs', r.turn_ms, 'wolves', r.wolves, 'roles', r.roles, 'status', r.status, 'game', r.game,
    'seats', (select jsonb_agg(case when r.tokens[i] is not null or (r.status = 'playing' and r.plays[i]) then jsonb_build_object('name', r.names[i], 'here', r.tokens[i] is not null, 'plays', r.status <> 'waiting' and r.plays[i], 'alive', r.alive[i], 'wins', r.wins[i]) end order by i) from generate_series(1, 12) i),
    'seat', me - 1,
    'phase', r.phase, 'day', r.day, 'step', r.step, 'limitMs', r.limit_ms,
    'elapsedMs', case when r.turn_at is null then 0 else greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint end,
    -- One's own role, those of the dead, wolves to each other, and everything to the dead themselves.
    'cast', case when r.status = 'playing' then (select jsonb_agg(case when r.plays[i] and (i = me or ghost or not r.alive[i] or (r.cast_[i] = 1 and r.cast_[me] = 1 and r.plays[me])) then r.cast_[i] end order by i) from generate_series(1, 12) i) end,
    'ghost', ghost,
    'picks', case when r.status = 'playing' then (select jsonb_agg(case when r.phase in ('day', 'vote') or i = me or (r.phase = 'night' and r.cast_[i] = 1 and r.cast_[me] = 1 and r.plays[me] and r.alive[me]) then r.picks[i] else 0 end order by i) from generate_series(1, 12) i) end,
    -- Only the witch hears who was bitten, and only the guard who was watched over last.
    'potions', case when r.status = 'playing' and r.plays[me] and r.cast_[me] = 4 then jsonb_build_object('heal', r.heal, 'poison', r.poison, 'victim', case when r.phase = 'witch' and r.alive[me] and r.heal and r.victim > 0 then r.victim - 1 end) end,
    'guarded', case when r.status = 'playing' and r.plays[me] and r.cast_[me] = 3 and r.guarded > 0 then r.guarded - 1 end,
    'shooter', case when r.status = 'playing' and r.phase = 'hunter' then r.shooter - 1 end,
    'story', (select coalesce(jsonb_agg(e - 'who' order by n), '[]') from jsonb_array_elements(r.story) with ordinality as x(e, n) where r.status = 'over' or ghost or not e ? 'who' or (r.plays[me] and e -> 'who' @> to_jsonb(me - 1))),
    'result', r.result, 'says', private.heard(r.says), 'version', r.version)
    || private.hosting(r.owner, r.owner_at, r.alone_at, r.shut, r.setup, r.tokens, p_token)
  from (select m.me, coalesce(r.status = 'playing' and r.plays[m.me] and not r.alive[m.me] and not (r.phase = 'hunter' and r.shooter = m.me), false) as ghost
    from (select case when p_token is not null then array_position(r.tokens, p_token) end as me) m) g
$$;

create or replace function private.wolf_save(r private.wolf_rooms) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
begin
  update private.wolf_rooms set (tokens, names, wins, status, game, plays, cast_, alive, phase, day, step, turn_at, limit_ms, picks, victim, guarded, heal, poison, shooter, after_, story, result, says, version)
    = (r.tokens, r.names, r.wins, r.status, r.game, r.plays, r.cast_, r.alive, r.phase, r.day, r.step, r.turn_at, r.limit_ms, r.picks, r.victim, r.guarded, r.heal, r.poison, r.shooter, r.after_, r.story, r.result, r.says, r.version + 1)
  where id = r.id returning * into r;
  begin
    perform realtime.send(jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, false);
  exception when others then null; -- browsers also poll, so a missed signal only costs a moment
  end;
  return r;
end $$;
create or replace function private.wolf_locked(p_id text) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
declare r private.wolf_rooms;
begin
  select * into r from private.wolf_rooms where id = lower(p_id) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return r;
end $$;

-- The rules ---------------------------------------------------------------------------------------------------------------

-- `p_who`: the seats that alone may know for now; null when everybody may.
create or replace function private.wolf_note(r private.wolf_rooms, p_event jsonb, p_who integer[] default null) returns private.wolf_rooms
language plpgsql immutable set search_path = '' as $$
begin
  r.story := r.story || jsonb_build_array(p_event || jsonb_build_object('n', jsonb_array_length(r.story) + 1, 'day', r.day)
    || case when p_who is null then '{}'::jsonb else jsonb_build_object('who', (select jsonb_agg(w - 1) from unnest(p_who) w)) end);
  return r;
end $$;
-- The seats with a role that are still alive.
create or replace function private.wolf_with(r private.wolf_rooms, p_role integer) returns integer[]
language sql immutable set search_path = '' as $$ select array(select i from generate_series(1, 12) i where r.alive[i] and r.cast_[i] = p_role order by i) $$;
create or replace function private.wolf_enter(r private.wolf_rooms, p_phase text) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
begin
  if p_phase = 'night' then r.day := r.day + 1; r.victim := 0; end if;
  r.phase := p_phase; r.step := r.step + 1; r.picks := array_fill(0, '{12}'); r.turn_at := clock_timestamp();
  r.limit_ms := case p_phase when 'night' then case when r.day = 1 then 60000 else 45000 end
    -- As long for a witch without potions, or everybody could tell; her browser passes after a while.
    when 'witch' then 30000
    when 'day' then r.turn_ms when 'vote' then 45000 when 'hunter' then 30000 else 8000 end;
  return r;
end $$;

-- Ends the game when one side has won. Wolves win once they are as many as the others.
create or replace function private.wolf_won(r private.wolf_rooms) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
declare w integer := cardinality(private.wolf_with(r, 1)); n integer := cardinality(array_positions(r.alive, true)); wolves boolean;
begin
  if w > 0 and w * 2 < n then return r; end if;
  wolves := w > 0;
  r := private.wolf_note(r, jsonb_build_object('t', 'end', 'wolves', wolves));
  r.status := 'over'; r.turn_at := null; r.step := r.step + 1;
  for i in 1..12 loop if r.plays[i] and r.tokens[i] is not null and (r.cast_[i] = 1) = wolves then r.wins[i] := r.wins[i] + 1; end if; end loop;
  r.result := jsonb_build_object('wolves', wolves, 'names', to_jsonb(r.names), 'cast', (select jsonb_agg(case when r.plays[i] then r.cast_[i] end order by i) from generate_series(1, 12) i), 'alive', to_jsonb(r.alive));
  return r;
end $$;

-- After somebody died: the hunter's last shot, the end, or `p_next`.
create or replace function private.wolf_after(r private.wolf_rooms, p_dead integer[], p_next text) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
declare h integer := (select d from unnest(p_dead) d where r.cast_[d] = 5 and r.tokens[d] is not null limit 1);
begin
  if h is not null then r.shooter := h; r.after_ := p_next; return private.wolf_enter(r, 'hunter'); end if;
  r := private.wolf_won(r);
  if r.status = 'over' then return r; end if;
  -- By day people get a moment to take it in before night falls.
  return private.wolf_enter(r, case when p_next = 'night' then 'verdict' else p_next end);
end $$;

create or replace function private.wolf_dawn(r private.wolf_rooms, p_poisoned integer) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
declare dead integer[];
begin
  dead := array(select i from generate_series(1, 12) i where r.alive[i] and (i = p_poisoned or (i = r.victim and i <> r.guarded)) order by i);
  for i in 1..12 loop if i = any (dead) then r.alive[i] := false; end if; end loop;
  r := private.wolf_note(r, jsonb_build_object('t', 'dawn', 'dead', (select coalesce(jsonb_agg(jsonb_build_object('seat', d - 1, 'role', r.cast_[d])), '[]') from unnest(dead) d)));
  return private.wolf_after(r, dead, 'day');
end $$;

-- Closes a phase, with whatever was chosen until now.
create or replace function private.wolf_close(r private.wolf_rooms) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
declare pack integer[]; g integer; out_ integer; most integer; ties integer;
begin
  if r.phase = 'night' then
    pack := private.wolf_with(r, 1);
    -- The most wanted; among equals chance decides.
    select r.picks[w] into r.victim from unnest(pack) w where r.picks[w] > 0 and r.alive[r.picks[w]] group by r.picks[w] order by count(*) desc, gen_random_uuid() limit 1;
    r.victim := coalesce(r.victim, 0);
    r := private.wolf_note(r, jsonb_build_object('t', 'bite', 'at', nullif(r.victim, 0) - 1), array(select i from generate_series(1, 12) i where r.plays[i] and r.cast_[i] = 1));
    g := (private.wolf_with(r, 3))[1]; r.guarded := coalesce(r.picks[g], 0);
    if r.guarded > 0 then r := private.wolf_note(r, jsonb_build_object('t', 'guard', 'by', g - 1, 'at', r.guarded - 1), array[g]); end if;
    if cardinality(private.wolf_with(r, 4)) > 0 then return private.wolf_enter(r, 'witch'); end if;
    return private.wolf_dawn(r, 0);
  elsif r.phase = 'witch' then return private.wolf_dawn(r, 0);
  elsif r.phase = 'day' then return private.wolf_enter(r, 'vote');
  elsif r.phase = 'vote' then
    select count(*) into most from unnest(r.picks) p where p > 0 group by p order by count(*) desc limit 1;
    select count(*), min(p) into ties, out_ from (select p from unnest(r.picks) p where p > 0 group by p having count(*) = most) x;
    -- Equal votes, or most of them for nobody, and nobody hangs.
    if ties is distinct from 1 or out_ = 13 then out_ := null; end if;
    r := private.wolf_note(r, jsonb_build_object('t', 'vote', 'votes', to_jsonb(r.picks), 'at', out_ - 1, 'role', r.cast_[out_]));
    if out_ is not null then r.alive[out_] := false; end if;
    return private.wolf_after(r, array_remove(array[out_], null), 'night');
  elsif r.phase = 'hunter' then
    r := private.wolf_note(r, jsonb_build_object('t', 'shot', 'by', r.shooter - 1, 'at', null));
    return private.wolf_after(r, '{}', r.after_);
  end if;
  return private.wolf_enter(r, 'night');
end $$;

-- Goes on as soon as nobody is left to wait for.
create or replace function private.wolf_settle(r private.wolf_rooms) returns private.wolf_rooms
language plpgsql volatile set search_path = '' as $$
declare living integer[] := array_positions(r.alive, true); pack integer[] := private.wolf_with(r, 1); done boolean := false;
begin
  if r.status <> 'playing' then return r; end if;
  if r.phase = 'night' then
    done := (select count(distinct r.picks[w]) = 1 and bool_and(r.picks[w] > 0 and r.alive[r.picks[w]]) from unnest(pack) w)
      and not exists (select 1 from unnest(private.wolf_with(r, 2) || private.wolf_with(r, 3)) i where r.picks[i] = 0);
  elsif r.phase = 'day' then done := (select count(*) from unnest(living) i where r.picks[i] = 1) * 2 > cardinality(living);
  elsif r.phase = 'vote' then done := not exists (select 1 from unnest(living) i where r.picks[i] = 0); end if;
  return case when done then private.wolf_close(r) else r end;
end $$;

-- What a browser may ask --------------------------------------------------------------------------------------------------

create or replace function private.wolf_fair(p_turn integer, p_wolves integer, p_roles integer) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(p_turn between 60 and 600 and p_wolves between 0 and 4 and p_roles between 0 and 15, false) $$;

create or replace function public.wolf_create(p_token uuid, p_turn integer, p_wolves integer, p_roles integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.wolf_rooms;
begin
  if p_token is null or not private.wolf_fair(p_turn, p_wolves, p_roles) then raise exception 'BAD_INPUT'; end if;
  delete from private.wolf_rooms where created_at < now() - interval '7 days';
  -- This slows abuse rather than stopping it.
  if (select count(*) from private.wolf_rooms where created_at > now() - interval '1 minute') >= 600 then raise exception 'TOO_MANY_ROOMS'; end if;
  insert into private.wolf_rooms (id, turn_ms, wolves, roles, owner) values ('3' || private.new_id(), p_turn * 1000, p_wolves, p_roles, p_token) returning * into r;
  return private.wolf_view(r, p_token);
end $$;

create or replace function public.wolf_state(p_id text, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r private.wolf_rooms;
begin
  select * into r from private.wolf_rooms where id = lower(p_id);
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return private.wolf_view(r, p_token);
end $$;

-- Sits down, or changes seats before a game. Nobody comes into a game that is on.
create or replace function public.wolf_join(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.wolf_rooms := private.wolf_locked(p_id); i integer := array_position(r.tokens, p_token); want integer := p_seat + 1; called text := left(coalesce(p_name, ''), 24); won integer := 0;
begin
  if p_token is null or want not between 1 and 12 then raise exception 'BAD_INPUT'; end if;
  if i is not null and (want is null or want = i or r.status = 'playing') then return private.wolf_view(r, p_token); end if;
  if r.status = 'playing' then raise exception 'ROOM_STARTED'; end if;
  if want is null then
    select s into want from generate_series(1, 12) s where r.tokens[s] is null order by s limit 1;
    if want is null then raise exception 'WOLF_FULL'; end if;
  elsif r.tokens[want] is not null then raise exception 'SEAT_TAKEN'; end if;
  if i is not null then called := r.names[i]; won := r.wins[i]; r.tokens[i] := null; r.names[i] := ''; r.wins[i] := 0; end if;
  r.tokens[want] := p_token; r.names[want] := called; r.wins[want] := won;
  return private.wolf_view(private.wolf_save(r), p_token);
end $$;

create or replace function public.wolf_start(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.wolf_rooms; seats integer[]; n integer; w integer; s integer; bits integer; roles_ integer[]; k integer;
begin
  perform private.host_check(p_id, p_token);
  r := private.wolf_locked(p_id);
  if r.status <> 'playing' then
    -- New settings are taken over by the trigger only once this is stored, so they are read here.
    w := coalesce((r.setup ->> 'wolves')::integer, r.wolves); bits := coalesce((r.setup ->> 'roles')::integer, r.roles); r.turn_ms := coalesce((r.setup ->> 'turn_ms')::integer, r.turn_ms);
    -- gen_random_uuid cannot be guessed from earlier values, as random() can.
    seats := array(select i from generate_series(1, 12) i where r.tokens[i] is not null order by gen_random_uuid()); n := cardinality(seats);
    if n < 4 then raise exception 'BAD_INPUT'; end if;
    if w = 0 then w := case when n < 7 then 1 when n < 10 then 2 else 3 end; end if;
    w := least(w, (n - 1) / 2);
    roles_ := array_fill(1, array[w]);
    -- At least one plain villager.
    foreach s in array '{1,2,4,8}'::integer[] loop if bits & s > 0 and cardinality(roles_) < n - 1 then roles_ := roles_ || (case s when 1 then 2 when 2 then 3 when 4 then 4 else 5 end); end if; end loop;
    r.cast_ := array_fill(0, '{12}'); r.plays := array_fill(false, '{12}');
    for k in 1..n loop r.cast_[seats[k]] := coalesce(roles_[k], 6); r.plays[seats[k]] := true; end loop;
    r.alive := r.plays; r.game := r.game + 1; r.status := 'playing'; r.day := 0; r.guarded := 0; r.heal := true; r.poison := true; r.shooter := 0; r.story := '[]'; r.result := null; r.says := '[]';
    r := private.wolf_note(r, jsonb_build_object('t', 'start', 'count', (select jsonb_agg((select count(*) from unnest(r.cast_) c where c = x) order by x) from generate_series(1, 6) x)));
    r := private.wolf_save(private.wolf_enter(r, 'night'));
  end if;
  return private.wolf_view(r, p_token);
end $$;

-- Everything a player does. `p_step` is what they saw, so a stale or repeated request changes nothing.
create or replace function public.wolf_act(p_id text, p_token uuid, p_step integer, p_act jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.wolf_rooms := private.wolf_locked(p_id); me integer := case when p_token is not null then array_position(r.tokens, p_token) end; mine integer; at_ integer; heals boolean; shot integer[];
begin
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status <> 'playing' or r.step is distinct from p_step or not r.plays[me] then return private.wolf_view(r, p_token); end if;
  if p_act ? 'at' and coalesce(p_act ->> 'at', '0') !~ '^([0-9]|1[0-2])$' then raise exception 'BAD_INPUT'; end if;
  mine := r.cast_[me]; at_ := (p_act ->> 'at')::integer + 1;
  -- Seat 12 from outside, 13 in here: nobody.
  if at_ between 1 and 12 and not r.alive[at_] then raise exception 'BAD_INPUT'; end if;
  if r.phase = 'hunter' then
    if me <> r.shooter then raise exception 'BAD_INPUT'; end if;
    if at_ between 1 and 12 then
      r := private.wolf_note(r, jsonb_build_object('t', 'shot', 'by', me - 1, 'at', at_ - 1, 'role', r.cast_[at_])); r.alive[at_] := false; shot := array[at_];
    else r := private.wolf_note(r, jsonb_build_object('t', 'shot', 'by', me - 1, 'at', null)); shot := '{}'; end if;
    return private.wolf_view(private.wolf_save(private.wolf_after(r, shot, r.after_)), p_token);
  end if;
  if not r.alive[me] then raise exception 'BAD_INPUT'; end if;
  if r.phase = 'night' then
    if mine not in (1, 2, 3) or at_ is null or at_ = 13 or (mine = 1 and r.cast_[at_] = 1) or (mine = 2 and at_ = me) or (mine = 3 and at_ = r.guarded) then raise exception 'BAD_INPUT'; end if;
    -- The seer looks once a night and hears at once.
    if mine = 2 then
      if r.picks[me] > 0 then return private.wolf_view(r, p_token); end if;
      r := private.wolf_note(r, jsonb_build_object('t', 'look', 'by', me - 1, 'at', at_ - 1, 'wolf', r.cast_[at_] = 1), array[me]);
    end if;
    r.picks[me] := at_;
  elsif r.phase = 'witch' then
    heals := coalesce(p_act -> 'heal' = 'true', false);
    if mine <> 4 or (heals and not (r.heal and r.victim > 0)) or (at_ is not null and (not r.poison or at_ = 13 or at_ = me)) then raise exception 'BAD_INPUT'; end if;
    if heals then r := private.wolf_note(r, jsonb_build_object('t', 'heal', 'by', me - 1, 'at', r.victim - 1), array[me]); r.heal := false; r.victim := 0; end if;
    if at_ is not null then r := private.wolf_note(r, jsonb_build_object('t', 'poison', 'by', me - 1, 'at', at_ - 1), array[me]); r.poison := false; end if;
    r := private.wolf_dawn(r, coalesce(at_, 0));
  elsif r.phase = 'day' then r.picks[me] := 1 - r.picks[me];
  elsif r.phase = 'vote' then
    if at_ is null or at_ = me then raise exception 'BAD_INPUT'; end if;
    r.picks[me] := at_;
  else return private.wolf_view(r, p_token); end if;
  return private.wolf_view(private.wolf_save(private.wolf_settle(r)), p_token);
end $$;

-- The server has no clock of its own: anybody seated may say that the time is up.
create or replace function public.wolf_tick(p_id text, p_token uuid, p_step integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.wolf_rooms := private.wolf_locked(p_id);
begin
  if p_token is null or array_position(r.tokens, p_token) is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' and r.step = p_step and clock_timestamp() >= r.turn_at + (r.limit_ms + case when r.phase = 'verdict' then 0 else 800 end) * interval '1 millisecond' then
    r := private.wolf_save(private.wolf_close(r));
  end if;
  return private.wolf_view(r, p_token);
end $$;

-- Whoever leaves a running game leaves the village for good.
create or replace function public.wolf_leave(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.wolf_rooms := private.wolf_locked(p_id); i integer := case when p_token is not null then array_position(r.tokens, p_token) end;
begin
  if i is not null then
    r.tokens[i] := null; r.wins[i] := 0;
    if r.status = 'playing' and r.plays[i] then
      if r.alive[i] then
        r.alive[i] := false; r := private.wolf_note(r, jsonb_build_object('t', 'left', 'at', i - 1, 'role', r.cast_[i]));
        -- While a hunter aims, the count waits for the shot.
        if r.phase <> 'hunter' then r := private.wolf_settle(private.wolf_won(r)); end if;
      elsif r.phase = 'hunter' and r.shooter = i then r := private.wolf_close(r); end if;
    else r.names[i] := ''; end if;
    r := private.wolf_save(r);
  end if;
  return private.wolf_view(r, p_token);
end $$;

-- The parts every room shares, now with this one ----------------------------------------------------------------------------

create or replace function private.kind(p_id text) returns text language sql immutable set search_path = '' as $$
  select case when length(p_id) = 8 then '' when length(p_id) = 9 then (array['wolf_', 'four_', 'poker_', 'horse_', 'binh_', 'ship_', 'land_'])[position(left(p_id, 1) in '3456789')] end
$$;
drop trigger if exists hosted on private.wolf_rooms;
create trigger hosted before insert or update on private.wolf_rooms for each row execute function private.hosted();

-- As before, for up to twelve seats.
create or replace function public.host_claim(p_id text, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kind text := private.kind(p_id); away boolean;
begin
  if p_token is null or kind is null then raise exception 'BAD_INPUT'; end if;
  execute format('select owner is null or owner_at < clock_timestamp() - interval ''90 seconds'' from private.%I where id = lower($1) for update', kind || 'rooms') into away using p_id;
  if away is null then raise exception 'ROOM_NOT_FOUND'; end if;
  if not exists (select 1 from generate_series(0, 11) i where private.host_seat(p_id, i) = p_token) then raise exception 'NOT_A_PLAYER'; end if;
  if not away then raise exception 'HOST_BACK'; end if;
  execute format('update private.%I set owner = $2, owner_at = clock_timestamp() where id = lower($1)', kind || 'rooms') using p_id, p_token;
  return private.host_told(p_id, p_token);
end $$;

-- As before, with this kind of room.
create or replace function public.host_set(p_id text, p_token uuid, p_set jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms; turn_ integer; goal_ integer; board_ integer; wolves_ integer; roles_ integer;
begin
  if private.kind(p_id) = 'wolf_' then
    perform private.host_check(p_id, p_token);
    turn_ := (p_set ->> 'turn')::integer; wolves_ := (p_set ->> 'wolves')::integer; roles_ := (p_set ->> 'roles')::integer;
    if not private.wolf_fair(turn_, wolves_, roles_) then raise exception 'BAD_INPUT'; end if;
    update private.wolf_rooms set setup = jsonb_build_object('turn_ms', turn_ * 1000, 'wolves', wolves_, 'roles', roles_) where id = lower(p_id);
    return private.host_told(p_id, p_token);
  end if;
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

create or replace function public.say(p_id text, p_token uuid, p_code integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.land_rooms; w private.wolf_rooms; me integer; next jsonb;
begin
  if private.kind(p_id) is null or private.kind(p_id) not in ('land_', 'wolf_') then return private.say(p_id, p_token, p_code); end if;
  if p_code is null or p_code not between 0 and 31 then raise exception 'BAD_INPUT'; end if;
  if private.kind(p_id) = 'wolf_' then
    w := private.wolf_locked(p_id); me := case when p_token is not null then array_position(w.tokens, p_token) end;
    if me is null then raise exception 'NOT_A_PLAYER'; end if;
    -- At night the village sleeps, and the dead keep silent.
    if w.status <> 'playing' or (w.alive[me] and w.phase not in ('night', 'witch')) then
      next := private.say(w.says, (me - 1)::text, p_code);
      if next is not null then w.says := next; w := private.wolf_save(w); end if;
    end if;
    return private.wolf_view(w, p_token);
  end if;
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
  foreach f in array array['wolf_create(uuid, integer, integer, integer)', 'wolf_state(text, uuid)', 'wolf_join(text, uuid, text, integer)', 'wolf_start(text, uuid)',
    'wolf_act(text, uuid, integer, jsonb)', 'wolf_tick(text, uuid, integer)', 'wolf_leave(text, uuid)', 'host_claim(text, uuid)', 'host_set(text, uuid, jsonb)', 'say(text, uuid, integer)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
