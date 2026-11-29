-- Podcast qualified plays: one per episode and playback session.
-- Counts are incremented only by a server-side trigger after a unique insert.
alter table public.podcast_episodes
  add column if not exists qualified_plays bigint not null default 0
    check (qualified_plays >= 0);
create table if not exists public.podcast_episode_plays (
  episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
  play_session_id uuid not null,
  audible_ms integer not null check (audible_ms between 1000 and 86400000),
  counted_at timestamptz not null default now(),
  primary key (episode_id, play_session_id)
);
create index if not exists podcast_episode_plays_counted_idx on public.podcast_episode_plays(counted_at desc);
alter table public.podcast_episode_plays enable row level security;
revoke all on public.podcast_episode_plays from public, anon, authenticated;
grant select, insert on public.podcast_episode_plays to service_role;
create or replace function public.increment_podcast_qualified_play()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.podcast_episodes set qualified_plays=qualified_plays+1
  where id=new.episode_id;
  return new;
end;
$$;
revoke all on function public.increment_podcast_qualified_play() from public,anon,authenticated;
drop trigger if exists podcast_episode_qualified_play on public.podcast_episode_plays;
create trigger podcast_episode_qualified_play
after insert on public.podcast_episode_plays
for each row execute function public.increment_podcast_qualified_play();
-- Backfill only historical qualified listening records; excludes untracked guests.
insert into public.podcast_episode_plays(episode_id,play_session_id,audible_ms)
select p.episode_id,md5(p.user_id::text || ':' || p.episode_id::text)::uuid,
       least(86400000,greatest(1000,floor(p.seconds * 1000)::integer))
from public.podcast_listening_progress p
join public.podcast_episodes e on e.id=p.episode_id
where p.seconds>=case when e.duration_seconds>0 then least(30,e.duration_seconds) else 30 end
on conflict do nothing;
