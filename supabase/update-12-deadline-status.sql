-- Update 12: mark deadlines done or snooze them.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- A deadline with no row here is "open". Done deadlines never get emailed.
-- A snoozed deadline gets no emails until snoozed_until (that day's reminder is sent as usual).

create table public.deadline_status (
  document_id uuid not null references public.documents (id) on delete cascade,
  detail_key text not null,          -- which deadline inside the document (its position in details)
  status text not null check (status in ('done', 'snoozed')),
  snoozed_until date,                -- only for snoozed
  updated_at timestamptz not null default now(),
  primary key (document_id, detail_key)
);
alter table public.deadline_status enable row level security;

-- Same lock as everything else: you only touch rows for your own documents.
create policy "Users read their deadline status" on public.deadline_status for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
create policy "Users add their deadline status" on public.deadline_status for insert to authenticated
  with check (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
create policy "Users change their deadline status" on public.deadline_status for update to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()))
  with check (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
create policy "Users remove their deadline status" on public.deadline_status for delete to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));

-- Snoozing or re-opening clears the "already sent" log, so the reminder can go out again.
-- update-7 already lets users delete their own log rows.
