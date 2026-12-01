-- Durable review queue only. No storage mutation and no automatic approval.
create table public.account_deletion_media_tasks (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.account_deletion_requests(id) on delete cascade,
 reference_key text not null check (length(reference_key)>0),
 sources jsonb not null check (jsonb_typeof(sources)='array'),
 status text not null check (status in ('unverified','shared','approved','processing','completed','failed')),
 provider text check (provider in ('r2','supabase')),
 bucket text,
 object_key text,
 attempts integer not null default 0 check (attempts between 0 and 5),
 next_attempt_at timestamptz,
 last_error_code text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 completed_at timestamptz,
 unique(request_id,reference_key),
 check (status in ('unverified','shared') or (provider is not null and nullif(bucket,'') is not null and nullif(object_key,'') is not null)),
 check ((status='completed')=(completed_at is not null))
);
alter table public.account_deletion_media_tasks enable row level security;
revoke all on public.account_deletion_media_tasks from public,anon,authenticated,service_role;
grant select,insert,update on public.account_deletion_media_tasks to service_role;
create index account_deletion_media_tasks_retry_idx on public.account_deletion_media_tasks(status,next_attempt_at)
 where status in ('approved','failed');
create or replace function public.stage_account_deletion_media(p_request_id uuid)
returns integer
language plpgsql security invoker set search_path=''
as $$
declare inventory jsonb; affected integer;
begin
 perform 1 from public.account_deletion_requests where id=p_request_id and status in ('pending','failed') for update;
 if not found then return 0; end if;
 inventory:=public.account_deletion_media_inventory(p_request_id);
 if inventory is null then return 0; end if;
 insert into public.account_deletion_media_tasks(request_id,reference_key,sources,status)
 select p_request_id,x->>'object_key',x->'sources',case when (x->>'shared')::boolean then 'shared' else 'unverified' end
 from jsonb_array_elements(inventory->'objects') x
 on conflict(request_id,reference_key) do update
 set sources=excluded.sources,status=excluded.status,updated_at=now()
 where account_deletion_media_tasks.status in ('shared','unverified');
 get diagnostics affected=row_count;
 return affected;
end;
$$;
revoke all on function public.stage_account_deletion_media(uuid) from public,anon,authenticated;
grant execute on function public.stage_account_deletion_media(uuid) to service_role;
comment on table public.account_deletion_media_tasks is 'Unverified storage reference queue. Approval and actual object removal require a separate verified executor.';
