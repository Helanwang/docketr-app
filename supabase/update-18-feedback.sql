-- Update 18: the Feedback form. People send a message from the app; it lands in this table,
-- and you read it in Supabase -> Table Editor -> feedback (newest first).
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- Each person can add and read only their own messages. Nobody can edit or delete them.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_user_idx on public.feedback (user_id, created_at desc);
alter table public.feedback enable row level security;
create policy "Users read their feedback" on public.feedback for select to authenticated using (user_id = auth.uid());
create policy "Users send feedback" on public.feedback for insert to authenticated with check (user_id = auth.uid());
