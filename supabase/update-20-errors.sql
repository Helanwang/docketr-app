-- update-20: a log of uploads and questions that failed (Helan, 2026-11-19).
-- Each row is the message the person saw ("Claude couldn't open this file…"), never the document's
-- contents or the question's words. Only the daily summary reads it (with the service key), so people
-- can add rows about themselves but can't read the log.
-- Run once in Supabase → SQL Editor → New query → paste → Run.

create table if not exists public.app_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('upload', 'question', 'other')),
  message text not null check (char_length(message) between 1 and 500),
  status int,
  file_type text,
  created_at timestamptz not null default now()
);
create index if not exists app_errors_created_idx on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;
drop policy if exists "Users log their errors" on public.app_errors;
create policy "Users log their errors" on public.app_errors for insert to authenticated with check (user_id = auth.uid());
