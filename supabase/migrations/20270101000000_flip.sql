-- Cờ lật in the two-player rooms. Apply after 20261231000000_binh_pay.sql.
alter table private.rooms drop constraint if exists rooms_sport_check;
alter table private.rooms add constraint rooms_sport_check check (sport in ('chess', 'xiangqi', 'walls', 'caro', 'quan', 'flip'));

create or replace function public.create_room(p_token uuid, p_name text, p_base integer, p_inc integer, p_color text, p_sport text default 'chess') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.rooms; as_white boolean;
begin
  if p_token is null or p_base is null or p_inc is null or p_base not between 30 and 10800 or p_inc not between 0 and 180
     or p_sport is null or p_sport not in ('chess', 'xiangqi', 'walls', 'caro', 'quan', 'flip') then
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
  if p_move is null or p_move !~ (case r.sport when 'xiangqi' then '^[a-i][0-9][a-i][0-9]$' when 'walls' then '^([a-i][1-9]|[a-h][1-8][hv])$' when 'caro' then '^[a-o]([1-9]|1[0-5])$' when 'quan' then '^(10|[1-9])[lr]$' when 'flip' then '^([a-h][1-8]|pass)$' else '^[a-h][1-8][a-h][1-8][qrbn]?$' end) or cardinality(r.moves) >= 1000 then raise exception 'BAD_INPUT'; end if;
  if (p_result is null) <> (p_reason is null)
     or (p_reason = 'checkmate' and p_result <> case me when 'w' then '1-0' else '0-1' end)
     or (p_reason in ('threefold', 'insufficient', 'fifty') and p_result <> '1/2-1/2')
     -- Having no move draws in chess and loses in xiangqi. Endless checking loses for whoever checks,
     -- and either side can be the one completing the repetition.
     or (p_reason = 'stalemate' and p_result <> case when r.sport = 'chess' then '1/2-1/2' when me = 'w' then '1-0' else '0-1' end)
     or (p_reason = 'perpetual' and (r.sport <> 'xiangqi' or p_result = '1/2-1/2'))
     -- The wall game is won by whoever steps onto the far row, and drawn only by repetition.
     or (p_reason = 'goal' and (r.sport <> 'walls' or p_result <> case me when 'w' then '1-0' else '0-1' end))
     or (r.sport = 'walls' and p_reason not in ('goal', 'threefold'))
     -- Caro is won by whoever makes five, and drawn when the paper is full.
     or (p_reason = 'five' and p_result <> case me when 'w' then '1-0' else '0-1' end)
     or (p_reason = 'full' and p_result <> '1/2-1/2')
     or (r.sport = 'caro') <> (p_reason in ('five', 'full'))
     -- In Ô ăn quan the stones are counted at the end, so any result can follow any move.
     or (r.sport = 'quan') <> (p_reason in ('cleared', 'most', 'still'))
     -- In Cờ lật the discs are counted when neither side can move.
     or (r.sport = 'flip') <> (p_reason = 'counted')
     or p_reason not in ('checkmate', 'stalemate', 'threefold', 'insufficient', 'fifty', 'perpetual', 'goal', 'five', 'full', 'cleared', 'most', 'still', 'counted') then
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
