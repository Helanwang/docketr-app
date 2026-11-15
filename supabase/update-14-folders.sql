-- Update 14: your own (empty) folders.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- Documents already remember their own folder. This table only remembers folders you created,
-- so they still show up before anything is inside them.

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  path text[] not null,                     -- e.g. {Health,Dental}, 1 to 3 names
  created_at timestamptz not null default now(),
  unique (user_id, path)
);
alter table public.folders enable row level security;

create policy "Users read their folders" on public.folders for select to authenticated using (user_id = auth.uid());
create policy "Users add their folders" on public.folders for insert to authenticated with check (user_id = auth.uid());
create policy "Users change their folders" on public.folders for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Users remove their folders" on public.folders for delete to authenticated using (user_id = auth.uid());
