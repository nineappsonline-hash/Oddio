-- Read-only preflight. Does not delete or modify user content.
create or replace function public.account_deletion_inventory(p_request_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
with target as (
  select user_id from public.account_deletion_requests
  where id = p_request_id and user_id is not null and status in ('pending','processing','failed')
), artists as (
  select a.id from public.artists a join target t on a.owner_user_id=t.user_id
), tracks as (
  select tr.id from public.tracks tr join artists a on tr.artist_id=a.id
), shows as (
  select s.id from public.podcast_shows s join target t on s.owner_id=t.user_id
), audio as (
  select a.id,a.kind,a.object_key,
    exists(select 1 from public.audio_assets other where other.object_key=a.object_key and other.track_id not in (select id from tracks)) as shared
  from public.audio_assets a join tracks tr on a.track_id=tr.id
), episodes as (
  select e.id,e.audio_object_key,
    exists(select 1 from public.podcast_episodes other where other.audio_object_key=e.audio_object_key and other.show_id not in (select id from shows)) as shared
  from public.podcast_episodes e join shows s on e.show_id=s.id
)
select case when not exists(select 1 from target) then null else jsonb_build_object(
  'requestId',p_request_id,
  'artistIds',coalesce((select jsonb_agg(id) from artists),'[]'::jsonb),
  'trackIds',coalesce((select jsonb_agg(id) from tracks),'[]'::jsonb),
  'showIds',coalesce((select jsonb_agg(id) from shows),'[]'::jsonb),
  'audioAssets',coalesce((select jsonb_agg(to_jsonb(a)) from audio a),'[]'::jsonb),
  'episodes',coalesce((select jsonb_agg(to_jsonb(e)) from episodes e),'[]'::jsonb),
  'artworkAssets',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'objectKey',a.object_key)) from public.artwork_assets a join target t on a.owner_id=t.user_id),'[]'::jsonb),
  'staffReviewCount',(select count(*) from public.track_reviews r join target t on r.reviewer_id=t.user_id),
  'staffRoleCount',(select count(*) from public.staff_roles r join target t on r.user_id=t.user_id)
) end;
$$;
revoke all on function public.account_deletion_inventory(uuid) from public, anon, authenticated;
grant execute on function public.account_deletion_inventory(uuid) to service_role;
