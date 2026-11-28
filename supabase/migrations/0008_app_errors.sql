-- Errors from the live app, kept in Lantak's own database (no outside service sees them):
-- server render errors, server action failures and browser errors. Admins read them under Pengaturan.
-- Rows older than 90 days are removed as new ones arrive; nobody can edit or delete them from the app.
create table if not exists public.app_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('server', 'action', 'client')),
  place text check (length(place) <= 200),          -- page, route or action name
  message text not null check (length(message) <= 2000),
  stack text check (length(stack) <= 8000),
  digest text check (length(digest) <= 100),        -- the "Kode kejadian" shown on the error page
  path text check (length(path) <= 500),
  actor text default (auth.jwt()->>'email')
);
create index if not exists app_errors_at_idx on public.app_errors (at desc);
alter table public.app_errors enable row level security;
drop policy if exists err_read on public.app_errors;
drop policy if exists err_insert on public.app_errors;
create policy err_read on public.app_errors for select using ((select public.is_admin()));
create policy err_insert on public.app_errors for insert with check ((select public.is_admin()));

create or replace function public.prune_app_errors() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.app_errors where at < now() - interval '90 days';
  return null;
end $$;
revoke execute on function public.prune_app_errors() from public, anon, authenticated;
drop trigger if exists app_errors_prune on public.app_errors;
create trigger app_errors_prune after insert on public.app_errors for each statement execute function public.prune_app_errors();
