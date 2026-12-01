-- Service-only executor. Not exposed to clients or scheduled on production.
create or replace function public.execute_listener_deletion(p_request_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare target uuid; state text;
begin
  select user_id,status into target,state from public.account_deletion_requests
    where id=p_request_id for update;
  if not found then return 'not-found'; end if;
  if state='completed' then return 'completed'; end if;
  if target is null or state not in ('pending','failed') then return 'blocked'; end if;
  -- Lock identity and profile before checking dependent records.
  perform 1 from auth.users where id=target for update;
  if not found then return 'blocked'; end if;
  perform 1 from public.profiles where id=target for update;
  if exists(select 1 from public.artists where owner_user_id=target)
    or exists(select 1 from public.podcast_shows where owner_id=target)
    or exists(select 1 from public.staff_roles where user_id=target)
    or exists(select 1 from public.track_reviews where reviewer_id=target)
    or exists(select 1 from public.artwork_assets where owner_id=target)
    or exists(select 1 from public.profiles where id=target and avatar_key<>'')
    or exists(select 1 from public.playlists p where p.owner_id=target and
      (p.visibility<>'private' or p.cover_key<>'' or exists(select 1 from public.playlist_collaborators c where c.playlist_id=p.id and c.user_id<>target)))
    or exists(select 1 from public.listening_rooms where host_id=target)
    or exists(select 1 from public.comments parent join public.comments child on child.parent_id=parent.id where parent.user_id=target and child.user_id<>target)
  then return 'blocked'; end if;
  -- Storage ownership and non-cascade records require separate review.
  -- This implementation is intentionally limited to synthetic listener accounts.
  if current_setting('oddio.deletion_fixture_mode', true) is distinct from 'enabled'
    then return 'disabled'; end if;
  update public.account_deletion_requests set status='processing' where id=p_request_id;
  delete from public.playback_sessions where user_id=target;
  delete from auth.users where id=target;
  update public.account_deletion_requests set status='completed',completed_at=now() where id=p_request_id;
  return 'completed';
end;
$$;
revoke all on function public.execute_listener_deletion(uuid) from public, anon, authenticated, service_role;
-- No service role grant until complete storage and retention audit.
