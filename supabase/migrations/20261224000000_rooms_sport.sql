-- Friend games can be chess or xiangqi. Pages opened before this change keep working:
-- create_room without p_sport still makes a chess room, and chess rules are unchanged.
alter table private.rooms add column if not exists sport text not null default 'chess' check (sport in ('chess', 'xiangqi'));

create or replace function private.view(r private.rooms, p_token uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'sport', r.sport, 'baseMs', r.base_ms, 'incMs', r.inc_ms, 'white', r.white_name, 'black', r.black_name,
    'moves', to_jsonb(r.moves), 'whiteMs', r.white_ms, 'blackMs', r.black_ms,
    'elapsedMs', case when r.status = 'playing' and r.turn_at is not null
      then greatest(0, floor(extract(epoch from clock_timestamp() - r.turn_at) * 1000))::bigint else 0 end,
    'running', r.status = 'playing' and r.turn_at is not null,
    'status', r.status, 'result', r.result, 'reason', r.reason, 'drawOffer', r.draw_offer,
    'rematchOffer', r.rematch_offer, 'nextId', r.next_id, 'version', r.version,
    'seat', private.seat(r, p_token), 'free', case when r.white_token is null then 'w' when r.black_token is null then 'b' end)
$$;

-- One function with an optional last argument: two versions side by side would make the old call ambiguous.
drop function if exists public.create_room(uuid, text, integer, integer, text);

create or replace function public.create_room(p_token uuid, p_name text, p_base integer, p_inc integer, p_color text, p_sport text default 'chess') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; as_white boolean;
begin
  if p_token is null or p_base is null or p_inc is null or p_base not between 30 and 10800 or p_inc not between 0 and 180
     or p_sport is null or p_sport not in ('chess', 'xiangqi') then
    raise exception 'BAD_INPUT';
  end if;
  delete from private.rooms where created_at < now() - interval '7 days';
  -- Tokens are free to make, so this slows abuse rather than stopping it.
  if (select count(*) from private.rooms where created_at > now() - interval '1 minute' and p_token in (white_token, black_token)) >= 30
     or (select count(*) from private.rooms where created_at > now() - interval '1 minute') >= 600 then
    raise exception 'TOO_MANY_ROOMS';
  end if;
  as_white := case p_color when 'w' then true when 'b' then false else random() < 0.5 end;
  insert into private.rooms (id, sport, base_ms, inc_ms, white_ms, black_ms, white_token, black_token, white_name, black_name)
  values (private.new_id(), p_sport, p_base * 1000, p_inc * 1000, p_base * 1000, p_base * 1000,
    case when as_white then p_token end, case when not as_white then p_token end,
    case when as_white then left(coalesce(p_name, ''), 24) else '' end,
    case when not as_white then left(coalesce(p_name, ''), 24) else '' end)
  returning * into r;
  return private.view(r, p_token);
end $$;

create or replace function public.play_move(p_id text, p_token uuid, p_ply integer, p_move text, p_result text default null, p_reason text default null, p_bare boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms := private.locked(p_id); me text; turn text; spare integer;
begin
  me := private.seat(r, p_token);
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  turn := case when cardinality(r.moves) % 2 = 0 then 'w' else 'b' end;
  if r.status <> 'playing' or p_ply is distinct from cardinality(r.moves) or me <> turn then
    return private.view(r, p_token);
  end if;
  if p_move is null or p_move !~ (case r.sport when 'xiangqi' then '^[a-i][0-9][a-i][0-9]$' else '^[a-h][1-8][a-h][1-8][qrbn]?$' end) or cardinality(r.moves) >= 1000 then raise exception 'BAD_INPUT'; end if;
  if (p_result is null) <> (p_reason is null)
     or (p_reason = 'checkmate' and p_result <> case me when 'w' then '1-0' else '0-1' end)
     or (p_reason in ('threefold', 'insufficient', 'fifty') and p_result <> '1/2-1/2')
     -- Having no move draws in chess and loses in xiangqi. Endless checking loses for whoever checks,
     -- and either side can be the one completing the repetition.
     or (p_reason = 'stalemate' and p_result <> case when r.sport = 'chess' then '1/2-1/2' when me = 'w' then '1-0' else '0-1' end)
     or (p_reason = 'perpetual' and (r.sport <> 'xiangqi' or p_result = '1/2-1/2'))
     or p_reason not in ('checkmate', 'stalemate', 'threefold', 'insufficient', 'fifty', 'perpetual') then
    raise exception 'BAD_INPUT';
  end if;
  spare := private.time_left(r);
  if spare <= 0 then
    if coalesce(p_bare, false) then r := private.finish(r, '1/2-1/2', 'timeout-insufficient');
    else r := private.finish(r, case me when 'w' then '0-1' else '1-0' end, 'timeout'); end if;
    return private.view(r, p_token);
  end if;
  if r.turn_at is not null then
    if me = 'w' then r.white_ms := spare + r.inc_ms; else r.black_ms := spare + r.inc_ms; end if;
  end if;
  r.moves := r.moves || p_move;
  if r.draw_offer is distinct from me then r.draw_offer := null; end if;
  r.turn_at := case when cardinality(r.moves) >= 2 then clock_timestamp() end;
  if p_result is not null then r := private.finish(r, p_result, p_reason); else r := private.save(r); end if;
  return private.view(r, p_token);
end $$;

create or replace function public.room_action(p_id text, p_token uuid, p_action text, p_bare boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms := private.locked(p_id); me text; loser text; next private.rooms;
begin
  me := private.seat(r, p_token);
  if me is null then raise exception 'NOT_A_PLAYER'; end if;
  if r.status = 'playing' then
    if p_action = 'resign' then
      if cardinality(r.moves) < 2 then r := private.finish(r, '1/2-1/2', 'aborted');
      else r := private.finish(r, case me when 'w' then '0-1' else '1-0' end, 'resign'); end if;
    elsif p_action = 'draw' then
      if r.draw_offer is not null and r.draw_offer <> me then r := private.finish(r, '1/2-1/2', 'agreement');
      elsif r.draw_offer is null then r.draw_offer := me; r := private.save(r); end if;
    elsif p_action = 'decline' then
      if r.draw_offer is not null and r.draw_offer <> me then r.draw_offer := null; r := private.save(r); end if;
    elsif p_action = 'timeout' then
      -- p_bare: the side that still has time cannot mate, so the game is drawn.
      if private.time_left(r) <= 0 then
        loser := case when cardinality(r.moves) % 2 = 0 then 'w' else 'b' end;
        if coalesce(p_bare, false) then r := private.finish(r, '1/2-1/2', 'timeout-insufficient');
        else r := private.finish(r, case loser when 'w' then '0-1' else '1-0' end, 'timeout'); end if;
      end if;
    else raise exception 'BAD_INPUT'; end if;
  elsif r.status = 'over' and p_action = 'rematch' and r.next_id is null then
    if r.rematch_offer is not null and r.rematch_offer <> me then
      -- Same players, colours swapped.
      insert into private.rooms (id, sport, base_ms, inc_ms, white_ms, black_ms, white_token, black_token, white_name, black_name, status)
      values (private.new_id(), r.sport, r.base_ms, r.inc_ms, r.base_ms, r.base_ms, r.black_token, r.white_token, r.black_name, r.white_name, 'playing')
      returning * into next;
      r.next_id := next.id;
      r := private.save(r);
    elsif r.rematch_offer is null then r.rematch_offer := me; r := private.save(r); end if;
  end if;
  return private.view(r, p_token);
end $$;

revoke execute on function public.create_room(uuid, text, integer, integer, text, text) from public;
grant execute on function public.create_room(uuid, text, integer, integer, text, text) to anon, authenticated;
