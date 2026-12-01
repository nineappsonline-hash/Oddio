-- Staging only until deletion worker and ownership policy are reviewed.
create table public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','processing','completed','failed')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from anon, authenticated;
grant select, insert, update on public.account_deletion_requests to service_role;
comment on table public.account_deletion_requests is 'Server-only deletion queue; pending does not mean account deleted.';
