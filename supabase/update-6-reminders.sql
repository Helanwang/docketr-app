-- Update 6: email reminders.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.

-- Each user's reminder setting (on by default; no row means on).
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  reminders_enabled boolean not null default true
);
alter table public.profiles enable row level security;
create policy "Users read their own profile" on public.profiles for select to authenticated using (user_id = auth.uid());
create policy "Users add their own profile" on public.profiles for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their own profile" on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A log of which reminders were already sent, so nobody gets the same one twice.
-- No policies on purpose: only the server's daily job (with the service key) can touch it.
create table public.reminders_sent (
  document_id uuid not null references public.documents (id) on delete cascade,
  detail_key text not null,         -- which deadline inside the document
  days_before int not null,         -- 7 or 1
  sent_at timestamptz not null default now(),
  primary key (document_id, detail_key, days_before)
);
alter table public.reminders_sent enable row level security;
