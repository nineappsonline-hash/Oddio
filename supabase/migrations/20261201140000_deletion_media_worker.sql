-- Fixture-only worker protocol. No production storage adapter or approval grant.
alter table public.account_deletion_media_tasks add column lease_token uuid;
alter table public.account_deletion_media_tasks add column lease_until timestamptz;
create or replace function public.claim_deletion_media_fixture(p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare task public.account_deletion_media_tasks%rowtype;
begin
 if current_setting('oddio.deletion_fixture_mode',true) is distinct from 'enabled' then return null; end if;
 -- Expired fifth attempts are terminal, never reclaimed.
 update public.account_deletion_media_tasks set status='failed',lease_token=null,lease_until=null,
   next_attempt_at=null,last_error_code='lease-expired',updated_at=now()
 where request_id=p_request_id and status='processing' and lease_until<=now() and attempts>=5;
 select * into task from public.account_deletion_media_tasks
 where request_id=p_request_id and attempts<5 and bucket='oddio-deletion-fixture'
 and object_key like 'fixture/%'
 and ((status='approved' and (next_attempt_at is null or next_attempt_at<=now()))
   or (status='failed' and next_attempt_at<=now())
   or (status='processing' and lease_until<=now()))
 order by created_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 update public.account_deletion_media_tasks set status='processing',attempts=attempts+1,
 lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',updated_at=now(),next_attempt_at=null
 where id=task.id returning * into task;
 return to_jsonb(task);
end;
$$;
create or replace function public.finish_deletion_media_fixture(p_task_id uuid,p_lease uuid,p_success boolean,p_retryable boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if current_setting('oddio.deletion_fixture_mode',true) is distinct from 'enabled' then return false; end if;
 update public.account_deletion_media_tasks
 set status=case when p_success then 'completed' else 'failed' end,
 completed_at=case when p_success then now() else null end,
 last_error_code=case when p_success then null when p_retryable then 'temporary-storage-error' else 'permanent-storage-error' end,
 next_attempt_at=case when not p_success and p_retryable and attempts<5 then now()+make_interval(secs=>30*power(2,attempts-1)::integer) else null end,
 lease_token=null,lease_until=null,updated_at=now()
 where id=p_task_id and status='processing' and lease_token=p_lease and lease_until>now()
 and bucket='oddio-deletion-fixture' and object_key like 'fixture/%';
 return found;
end;
$$;
revoke all on function public.claim_deletion_media_fixture(uuid) from public,anon,authenticated,service_role;
revoke all on function public.finish_deletion_media_fixture(uuid,uuid,boolean,boolean) from public,anon,authenticated,service_role;
