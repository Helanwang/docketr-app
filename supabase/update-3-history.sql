-- Update 3: save every question and answer (the History tab).
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  question text not null,
  answer jsonb not null,            -- the answer pieces, each with its source quotes
  created_at timestamptz not null default now()
);

create index questions_user_idx on public.questions (user_id, created_at desc);

-- Same lock as documents: you only ever see, add or delete your own rows.
alter table public.questions enable row level security;

create policy "Users read their own questions"
  on public.questions for select to authenticated
  using (user_id = auth.uid());

create policy "Users add their own questions"
  on public.questions for insert to authenticated
  with check (user_id = auth.uid());

create policy "Users delete their own questions"
  on public.questions for delete to authenticated
  using (user_id = auth.uid());
