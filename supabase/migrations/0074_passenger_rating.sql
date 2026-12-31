-- Rider -> driver rating already existed (rate_driver, 0009). Driver ->
-- rider rating didn't exist at all. Mirrors 0009 exactly, in the other
-- direction.
alter table public.profiles add column if not exists passenger_rating numeric;
alter table public.profiles add column if not exists passenger_total_ratings integer;

alter table public.ride_requests add column if not exists driver_rating_of_passenger numeric;
alter table public.ride_requests add column if not exists driver_review_of_passenger text;

create or replace function public.rate_passenger(p_passenger_email text, p_rating numeric) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_total integer;
  v_avg numeric;
  v_new_total integer;
  v_new_avg numeric;
begin
  if p_rating < 1 or p_rating > 5 then
    raise exception 'rating must be between 1 and 5';
  end if;

  select id, coalesce(passenger_total_ratings, 0), coalesce(passenger_rating, 0)
    into v_id, v_total, v_avg
  from public.profiles
  where email = p_passenger_email
  for update;

  if v_id is null then
    raise exception 'passenger profile not found for %', p_passenger_email;
  end if;

  v_new_total := v_total + 1;
  v_new_avg := ((v_avg * v_total) + p_rating) / v_new_total;

  update public.profiles
  set passenger_rating = v_new_avg, passenger_total_ratings = v_new_total, updated_at = now()
  where id = v_id;

  return jsonb_build_object('success', true, 'passenger_rating', v_new_avg, 'passenger_total_ratings', v_new_total);
end;
$$;

revoke all on function public.rate_passenger(text, numeric) from public;
revoke all on function public.rate_passenger(text, numeric) from anon;
revoke all on function public.rate_passenger(text, numeric) from authenticated;
grant execute on function public.rate_passenger(text, numeric) to service_role;
