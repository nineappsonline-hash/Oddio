-- Production migration 20261129125447.
-- Qualify progress, complete or qualified events in Postgres itself, not only
-- when the browser sends a "qualified" event. Imported tracks sometimes have
-- duration_ms = 0, so an unknown duration needs a 30-second fallback.
-- The existing playback_qualified AFTER INSERT trigger updates both counters.

create or replace function public.auto_qualify_playback_event()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  required_ms integer;
begin
  select case when t.duration_ms > 0 then least(30000, t.duration_ms) else 30000 end
    into required_ms
  from public.tracks t
  where t.id = new.track_id;

  if required_ms is null or new.audible_ms < required_ms then
    new.qualified := false;
  elsif exists (
    select 1 from public.playback_events e
    where e.session_id = new.session_id
      and e.track_id = new.track_id
      and e.qualified = true
  ) then
    new.qualified := false;
  else
    new.qualified := true;
  end if;
  return new;
end;
$$;

revoke all on function public.auto_qualify_playback_event()
  from public, anon, authenticated;

drop trigger if exists playback_auto_qualify on public.playback_events;
create trigger playback_auto_qualify
before insert on public.playback_events
for each row execute function public.auto_qualify_playback_event();
