-- Update 8: lets a signed-in user delete their own account and everything in it.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- Deleting the account row also deletes (cascade) their documents, questions, settings and reminder log.
-- The app removes the stored FILES first, through the normal storage route, before calling this.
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

-- Only signed-in users may call it, and it can only ever delete their own account.
revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;
