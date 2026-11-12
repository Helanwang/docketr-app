-- Update 5: let users update their own documents (needed for automatic names and folders).
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
create policy "Users update their own documents"
  on public.documents for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
