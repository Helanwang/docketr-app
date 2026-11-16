-- Update 16: a usage log, so the plan limits (uploads per 12 months, questions per month) hold.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- Each upload and each question adds one row. People can read and add their own rows but can't
-- change or delete them, so deleting a document or a question can't be used to get around a limit.
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('upload', 'question')),
  created_at timestamptz not null default now()
);
create index usage_events_user_idx on public.usage_events (user_id, kind, created_at desc);
alter table public.usage_events enable row level security;
create policy "Users read their usage" on public.usage_events for select to authenticated using (user_id = auth.uid());
create policy "Users add their usage" on public.usage_events for insert to authenticated with check (user_id = auth.uid());
-- No update or delete policy on purpose. (Deleting your whole account still removes these rows.)
