-- Docketr database setup. Paste this whole file into Supabase:
-- Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run once on a new project.

-- 1. The documents table: one row per uploaded document.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  file_path text not null,          -- where the original file sits in private storage
  file_name text not null,
  mime_type text not null,
  title text not null,
  document_type text not null,
  summary text not null,
  details jsonb not null,           -- the list of dates, amounts, names, deadlines
  full_text text,                   -- the whole document as text, used to answer questions
  display_name text,                -- the clean name Docketr gives the file
  folder_path text[],               -- e.g. {Home,Apartment at 2420 Durant,2025}
  created_at timestamptz not null default now()
);

create index documents_user_idx on public.documents (user_id, created_at desc);

-- 2. Row Level Security: the lock that keeps "only you see your documents" true.
-- With this on, the database itself refuses to show a row to anyone but its owner.
alter table public.documents enable row level security;

create policy "Users read their own documents"
  on public.documents for select to authenticated
  using (user_id = auth.uid());

create policy "Users add their own documents"
  on public.documents for insert to authenticated
  with check (user_id = auth.uid());

create policy "Users delete their own documents"
  on public.documents for delete to authenticated
  using (user_id = auth.uid());

-- 3. Private file storage. Not public: files are only reachable through
-- short-lived signed links, and each user can only touch their own folder.
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 20971520)
on conflict (id) do nothing;

create policy "Users read their own files"
  on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users upload to their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users delete their own files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4. Question history (the History tab). Same lock as documents.
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  question text not null,
  answer jsonb not null,
  created_at timestamptz not null default now()
);
create index questions_user_idx on public.questions (user_id, created_at desc);
alter table public.questions enable row level security;
create policy "Users read their own questions" on public.questions for select to authenticated using (user_id = auth.uid());
create policy "Users add their own questions" on public.questions for insert to authenticated with check (user_id = auth.uid());
create policy "Users delete their own questions" on public.questions for delete to authenticated using (user_id = auth.uid());

-- 5. Allow users to update their own documents (automatic names and folders).
create policy "Users update their own documents" on public.documents for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 6. Email reminders (see update-6-reminders.sql for the commented version).
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  reminders_enabled boolean not null default true
);
alter table public.profiles enable row level security;
create policy "Users read their own profile" on public.profiles for select to authenticated using (user_id = auth.uid());
create policy "Users add their own profile" on public.profiles for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their own profile" on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create table public.reminders_sent (
  document_id uuid not null references public.documents (id) on delete cascade,
  detail_key text not null,
  days_before int not null,
  sent_at timestamptz not null default now(),
  primary key (document_id, detail_key, days_before)
);
alter table public.reminders_sent enable row level security;

-- 7. Editing details clears that document's reminder log (see update-7-edit-details.sql).
create policy "Users clear reminder log for their own documents" on public.reminders_sent for delete to authenticated using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));

-- 8. Delete my account (see update-8-delete-account.sql).
create or replace function public.delete_my_account(check_only boolean default false)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if check_only then
    return; -- lets the app confirm this function exists BEFORE it deletes any files
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;
