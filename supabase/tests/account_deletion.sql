-- Disposable database only. All synthetic fixtures roll back.
begin;
do $$
begin
  if has_table_privilege('anon','public.account_deletion_requests','SELECT')
     or has_table_privilege('authenticated','public.account_deletion_requests','INSERT')
     or has_table_privilege('authenticated','public.account_deletion_requests','SELECT')
     or has_function_privilege('authenticated','public.account_deletion_inventory(uuid)','EXECUTE')
     or has_function_privilege('anon','public.account_deletion_inventory(uuid)','EXECUTE') then
    raise exception 'Deletion queue exposed to client roles';
  end if;
  if not has_function_privilege('service_role','public.account_deletion_inventory(uuid)','EXECUTE') then
    raise exception 'Service role cannot inspect deletion inventory';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.account_deletion_requests'::regclass) then
    raise exception 'Deletion queue RLS disabled';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('76000000-0000-4000-8000-000000000001','deletion-a@example.test','{"handle":"deletion-a"}'),
 ('76000000-0000-4000-8000-000000000002','deletion-b@example.test','{"handle":"deletion-b"}');
insert into public.artists(id,owner_user_id,slug,name) values
 ('76000000-0000-4000-8000-000000000011','76000000-0000-4000-8000-000000000001','deletion-test-a','Deletion Artist A'),
 ('76000000-0000-4000-8000-000000000012','76000000-0000-4000-8000-000000000002','deletion-test-b','Deletion Artist B');
insert into public.account_deletion_requests(id,user_id) values
 ('76000000-0000-4000-8000-000000000021','76000000-0000-4000-8000-000000000001');
insert into public.account_deletion_requests(user_id) values
 ('76000000-0000-4000-8000-000000000001') on conflict(user_id) do nothing;
do $$
declare inventory jsonb;
begin
  inventory := public.account_deletion_inventory('76000000-0000-4000-8000-000000000021');
  if inventory is null or inventory->'artistIds' <> '["76000000-0000-4000-8000-000000000011"]'::jsonb then
    raise exception 'Inventory includes incorrect artist ownership';
  end if;
  if public.account_deletion_inventory('76000000-0000-4000-8000-000000000099') is not null then
    raise exception 'Unknown request must return null';
  end if;
  if (select count(*) from public.account_deletion_requests where user_id='76000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'Duplicate request created';
  end if;
  if (select count(*) from auth.users where id in ('76000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000002')) <> 2 then
    raise exception 'Read-only preflight removed account';
  end if;
end $$;
-- Exercise the real transactional deletion only against disposable fixtures.
insert into auth.users(id,email,raw_user_meta_data) values
 ('76000000-0000-4000-8000-000000000003','deletion-c@example.test','{"handle":"deletion-c"}');
insert into public.account_deletion_requests(id,user_id) values
 ('76000000-0000-4000-8000-000000000023','76000000-0000-4000-8000-000000000003');
insert into public.playlists(id,owner_id,title,visibility) values
 ('76000000-0000-4000-8000-000000000033','76000000-0000-4000-8000-000000000003','Private deletion fixture','private'),
 ('76000000-0000-4000-8000-000000000034','76000000-0000-4000-8000-000000000002','Unrelated fixture','private');
do $$
begin
  if has_function_privilege('authenticated','public.execute_listener_deletion(uuid)','EXECUTE')
     or has_function_privilege('anon','public.execute_listener_deletion(uuid)','EXECUTE')
     or has_function_privilege('service_role','public.execute_listener_deletion(uuid)','EXECUTE') then
    raise exception 'Fixture executor exposed';
  end if;
  if public.execute_listener_deletion('76000000-0000-4000-8000-000000000023') <> 'disabled' then
    raise exception 'Deletion must be disabled by default';
  end if;
  perform set_config('oddio.deletion_fixture_mode','enabled',true);
  if public.execute_listener_deletion('76000000-0000-4000-8000-000000000021') <> 'blocked' then
    raise exception 'Creator deletion was not blocked';
  end if;
  if public.execute_listener_deletion('76000000-0000-4000-8000-000000000023') <> 'completed' then
    raise exception 'Listener deletion failed';
  end if;
  if exists(select 1 from auth.users where id='76000000-0000-4000-8000-000000000003')
    or exists(select 1 from public.profiles where id='76000000-0000-4000-8000-000000000003') then
    raise exception 'Listener identity remains';
  end if;
  if exists(select 1 from public.playlists where id='76000000-0000-4000-8000-000000000033')
    or not exists(select 1 from public.playlists where id='76000000-0000-4000-8000-000000000034') then
    raise exception 'Private playlist deletion isolation failed';
  end if;
  if not exists(select 1 from public.account_deletion_requests where id='76000000-0000-4000-8000-000000000023' and status='completed' and user_id is null and completed_at is not null) then
    raise exception 'Completion record invalid';
  end if;
  if public.execute_listener_deletion('76000000-0000-4000-8000-000000000023') <> 'completed' then
    raise exception 'Deletion retry not idempotent';
  end if;
  if (select count(*) from auth.users where id in ('76000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000002')) <> 2 then
    raise exception 'Unrelated identities removed';
  end if;
end $$;
-- Verify cross-catalog references without touching any storage provider.
update public.artists set cover_key='fixture/shared.png'
 where id='76000000-0000-4000-8000-000000000011';
update public.artists set avatar_key='fixture/shared.png'
 where id='76000000-0000-4000-8000-000000000012';
update public.profiles set avatar_key='fixture/private.png'
 where id='76000000-0000-4000-8000-000000000001';
do $$
declare inventory jsonb;
begin
 if has_function_privilege('authenticated','public.account_deletion_media_inventory(uuid)','EXECUTE')
    or has_function_privilege('anon','public.account_deletion_media_inventory(uuid)','EXECUTE') then
   raise exception 'Media inventory exposed to clients';
 end if;
 inventory:=public.account_deletion_media_inventory('76000000-0000-4000-8000-000000000021');
 if inventory is null or inventory->>'deletionAuthorized' is distinct from 'false' then
   raise exception 'Unexpected authorization';
 end if;
 if not exists(select 1 from jsonb_array_elements(inventory->'objects') x
    where x->>'object_key'='fixture/shared.png' and x->>'shared'='true') then
   raise exception 'Shared media not identified';
 end if;
 if not exists(select 1 from jsonb_array_elements(inventory->'objects') x
    where x->>'object_key'='fixture/private.png' and x->>'shared'='false'
      and x->>'requires_storage_verification'='true') then
   raise exception 'Private media classification invalid';
 end if;
 if public.account_deletion_media_inventory('76000000-0000-4000-8000-000000000099') is not null then
   raise exception 'Unknown request returned media';
 end if;
end $$;
-- Queue is a review ledger, never an automatic deletion grant.
do $$
declare req uuid:='76000000-0000-4000-8000-000000000021';
begin
 if has_table_privilege('authenticated','public.account_deletion_media_tasks','SELECT')
 or has_function_privilege('authenticated','public.stage_account_deletion_media(uuid)','EXECUTE') then
 raise exception 'Cleanup queue exposed';
 end if;
 perform public.stage_account_deletion_media(req);
 perform public.stage_account_deletion_media(req);
 if (select count(*) from public.account_deletion_media_tasks where request_id=req)<>2 then
 raise exception 'Duplicate or missing media task';
 end if;
 if not exists(select 1 from public.account_deletion_media_tasks where request_id=req and reference_key='fixture/shared.png' and status='shared') then
 raise exception 'Shared task not protected';
 end if;
 if not exists(select 1 from public.account_deletion_media_tasks where request_id=req and reference_key='fixture/private.png' and status='unverified') then
 raise exception 'Unverified task not protected';
 end if;
 if exists(select 1 from public.account_deletion_media_tasks where request_id=req and (attempts<>0 or provider is not null or status in ('approved','processing','completed'))) then
 raise exception 'Staging authorized destructive operation';
 end if;
end $$;
-- Simulate a verified fixture object, never a real storage deletion.
do $$
declare req uuid:='76000000-0000-4000-8000-000000000021'; task jsonb; tid uuid; token uuid;
begin
 perform set_config('oddio.deletion_fixture_mode','disabled',true);
 if public.claim_deletion_media_fixture(req) is not null then raise exception 'Worker enabled by default'; end if;
 if has_function_privilege('service_role','public.claim_deletion_media_fixture(uuid)','EXECUTE') then raise exception 'Fixture worker exposed'; end if;
 perform set_config('oddio.deletion_fixture_mode','enabled',true);
 if public.claim_deletion_media_fixture(req) is not null then raise exception 'Unverified task claimed'; end if;
 update public.account_deletion_media_tasks set status='approved',provider='r2',bucket='oddio-deletion-fixture',object_key='fixture/private.png'
 where request_id=req and reference_key='fixture/private.png';
 task:=public.claim_deletion_media_fixture(req);
 if task is null or (task->>'attempts')::integer<>1 then raise exception 'Claim failed'; end if;
 tid:=(task->>'id')::uuid; token:=(task->>'lease_token')::uuid;
 if public.claim_deletion_media_fixture(req) is not null then raise exception 'Duplicate claim'; end if;
 if public.finish_deletion_media_fixture(tid,gen_random_uuid(),true,false) then raise exception 'Invalid lease accepted'; end if;
 if not public.finish_deletion_media_fixture(tid,token,false,true) then raise exception 'Retry transition failed'; end if;
 if public.claim_deletion_media_fixture(req) is not null then raise exception 'Retry delay ignored'; end if;
 update public.account_deletion_media_tasks set next_attempt_at=now()-interval '1 second' where id=tid;
 task:=public.claim_deletion_media_fixture(req);
 if task is null or (task->>'attempts')::integer<>2 then raise exception 'Retry claim failed'; end if;
 if public.finish_deletion_media_fixture(tid,token,true,false) then raise exception 'Stale token accepted'; end if;
 if not public.finish_deletion_media_fixture(tid,(task->>'lease_token')::uuid,true,false) then raise exception 'Completion failed'; end if;
 if public.claim_deletion_media_fixture(req) is not null then raise exception 'Completed task reclaimed'; end if;
end $$;
rollback;
