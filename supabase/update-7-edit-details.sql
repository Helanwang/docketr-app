-- Update 7: let users edit a document's details, and reset its reminder log when they do.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- (When you change a date, the "already sent" log for that document is cleared,
--  so the new date gets its own reminders.)
create policy "Users clear reminder log for their own documents"
  on public.reminders_sent for delete to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
