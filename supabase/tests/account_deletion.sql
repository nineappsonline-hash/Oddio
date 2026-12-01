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
rollback;
