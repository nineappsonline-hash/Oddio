-- Read-only inventory, never an authorization to delete an object.
create or replace function public.account_deletion_media_inventory(p_request_id uuid)
returns jsonb
language sql stable security invoker set search_path=''
as $$
with target as (
 select user_id from public.account_deletion_requests
 where id=p_request_id and user_id is not null and status in ('pending','failed','processing')
), refs as (
 select id as owner_id,'profile-avatar'::text as source,avatar_key as object_key from public.profiles
 union all select owner_user_id,'artist-avatar',avatar_key from public.artists
 union all select owner_user_id,'artist-cover',cover_key from public.artists
 union all select a.owner_user_id,'album-artwork',b.artwork_key from public.albums b join public.artists a on a.id=b.artist_id
 union all select a.owner_user_id,'track-artwork',t.artwork_key from public.tracks t join public.artists a on a.id=t.artist_id
 union all select owner_id,'artwork-asset',object_key from public.artwork_assets
 union all select owner_id,'playlist-cover',cover_key from public.playlists
 union all select a.owner_user_id,'music-audio',m.object_key from public.audio_assets m join public.tracks t on t.id=m.track_id join public.artists a on a.id=t.artist_id
 union all select owner_id,'podcast-cover-url',cover_url from public.podcast_shows
 union all select s.owner_id,'podcast-audio',e.audio_object_key from public.podcast_episodes e join public.podcast_shows s on s.id=e.show_id
), owned as (
 select r.object_key,array_agg(distinct r.source order by r.source) as sources
 from refs r join target t on t.user_id=r.owner_id
 where nullif(btrim(r.object_key),'') is not null group by r.object_key
), classified as (
 select o.object_key,o.sources,
 exists(select 1 from refs r cross join target t where r.object_key=o.object_key and r.owner_id is distinct from t.user_id) as shared,
 true as requires_storage_verification
 from owned o
)
select case when not exists(select 1 from target) then null else jsonb_build_object(
 'requestId',p_request_id,
 'objects',coalesce((select jsonb_agg(to_jsonb(c) order by c.object_key) from classified c),'[]'::jsonb),
 'deletionAuthorized',false
) end;
$$;
revoke all on function public.account_deletion_media_inventory(uuid) from public,anon,authenticated;
grant execute on function public.account_deletion_media_inventory(uuid) to service_role;
