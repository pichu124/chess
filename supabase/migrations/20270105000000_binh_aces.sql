-- Bài binh: every ace earns points from everybody else, whatever else the hands do. Apply after 20270104000000_land.sql.
-- A fourteenth number in `pay` says how many, 0 for none. Rooms from before have thirteen, and go on without.
create or replace function private.binh_fair(p_pay integer[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(array_ndims(p_pay) = 1 and array_lower(p_pay, 1) = 1 and cardinality(p_pay) in (13, 14) and array_position(p_pay, null) is null and 1 <= all (p_pay[1:13]) and 0 <= all (p_pay) and 99 >= all (p_pay) and p_pay[7] <= 3 and p_pay[8] <= 3, false)
$$;

create or replace function private.binh_count(p_laid integer[], p_in boolean[], p_pay integer[]) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare s integer[] := array_fill(0, '{12}'); white integer[] := '{0,0,0,0}'; foul boolean[] := '{f,f,f,f}'; aces integer[] := '{0,0,0,0}'; net integer[] := '{0,0,0,0}';
  i integer; j integer; k integer; o integer; x integer; y integer; total integer; plus integer; minus integer;
begin
  for i in 1..4 loop
    continue when not p_in[i];
    o := 13 * (i - 1);
    white[i] := private.binh_white(p_laid[o + 1 : o + 13], p_pay);
    aces[i] := (select count(*) from unnest(p_laid[o + 1 : o + 13]) c where c >= 48);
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
    total := total + (aces[i] - aces[j]) * coalesce(p_pay[14], 0);
    net[i] := net[i] + total; net[j] := net[j] - total;
  end loop; end loop;
  return net;
end $$;
