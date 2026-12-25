-- People choose their own seat at a poker table. Whoever opens one may arrive standing; without the new
-- arguments both functions do what they did, so pages opened before this keep working.
drop function if exists public.poker_create(uuid, text, integer, integer, integer);
create or replace function public.poker_create(p_token uuid, p_name text, p_start integer, p_big integer, p_turn integer, p_sit boolean default true) returns jsonb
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
  if p_sit is distinct from false then r := private.poker_sit(r, 1, p_token, p_name); end if;
  return private.poker_view(private.poker_save(r), p_token);
end $$;

-- `p_seat` counts from 0, like everything the browser sees. Without it the table finds a place.
drop function if exists public.poker_join(text, uuid, text);
create or replace function public.poker_join(p_id text, p_token uuid, p_name text, p_seat integer default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.poker_rooms := private.poker_locked(p_id); i integer := array_position(r.tokens, p_token); was boolean[] := private.poker_ready(r); want integer := p_seat + 1;
begin
  if p_token is null or want not between 1 and 8 then raise exception 'BAD_INPUT'; end if;
  if i is not null then
    -- Back before the hand they left was over.
    if r.gone[i] then r.gone[i] := false; r := private.poker_save(r);
    -- Before the first hand everybody may still change places.
    elsif want <> i and r.status = 'waiting' then
      if r.tokens[want] is not null then raise exception 'SEAT_TAKEN'; end if;
      r.tokens[want] := p_token; r.names[want] := r.names[i]; r.stacks[want] := r.stacks[i]; r.away[want] := r.away[i]; r.lapses[want] := r.lapses[i]; r.idle_at[want] := r.idle_at[i];
      r.tokens[i] := null; r.names[i] := ''; r.stacks[i] := 0; r.away[i] := 0; r.lapses[i] := 0; r.idle_at[i] := null;
      r := private.poker_save(r);
    end if;
    return private.poker_view(r, p_token);
  end if;
  if want is not null then
    if r.tokens[want] is not null then raise exception 'SEAT_TAKEN'; end if;
    i := want;
  else
    select s into i from unnest('{1,5,3,7,2,6,4,8}'::integer[]) with ordinality as x(s, n) where r.tokens[s] is null order by n limit 1;
  end if;
  if i is null then
    -- A full table makes room by letting go of someone who stopped answering, or has not played for a while.
    select s into i from generate_series(1, 8) s where (r.away[s] = 2 or r.idle_at[s] < clock_timestamp() - interval '3 minutes') and not (r.status = 'playing' and r.dealt[s])
      order by r.away[s] = 2 desc, r.idle_at[s] limit 1;
    if i is null then raise exception 'POKER_FULL'; end if;
    r := private.poker_free(r, i);
  end if;
  return private.poker_view(private.poker_wake(private.poker_sit(r, i, p_token, p_name), was), p_token);
end $$;

revoke execute on function public.poker_create(uuid, text, integer, integer, integer, boolean), public.poker_join(text, uuid, text, integer) from public;
grant execute on function public.poker_create(uuid, text, integer, integer, integer, boolean), public.poker_join(text, uuid, text, integer) to anon, authenticated;
