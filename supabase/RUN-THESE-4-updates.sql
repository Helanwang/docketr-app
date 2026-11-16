-- Docketr: the four updates still missing in your Supabase (checked 2026-11-15).
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- Includes: update-8 (delete account), update-15 (manual folders), update-16 (usage credits), update-17 (cost log).

-- ===== update-8-delete-account.sql =====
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

-- ===== update-15-manual-folders.sql =====
-- Update 15: remember which documents you filed by hand.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- The "Auto-organize" button re-sorts everything EXCEPT documents you moved yourself
-- (or that sit in a folder you renamed), so your own choices are never undone.

alter table public.documents add column if not exists folder_manual boolean not null default false;

-- ===== update-16-usage.sql =====
-- Update 16: a usage log, so the plan limits (uploads per 12 months, questions per month) hold.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- Each upload and each question adds one row. People can read and add their own rows but can't
-- change or delete them, so deleting a document or a question can't be used to get around a limit.
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('upload', 'question')),
  created_at timestamptz not null default now()
);
create index usage_events_user_idx on public.usage_events (user_id, kind, created_at desc);
alter table public.usage_events enable row level security;
create policy "Users read their usage" on public.usage_events for select to authenticated using (user_id = auth.uid());
create policy "Users add their usage" on public.usage_events for insert to authenticated with check (user_id = auth.uid());
-- No update or delete policy on purpose. (Deleting your whole account still removes these rows.)

-- ===== update-17-costs.sql =====
-- Update 17: a cost log. Every Claude call's real dollar cost is saved here, so you can see what an
-- upload and a question actually cost, and so the monthly usage budget in the plan can hold.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- Rows can be read and added by their owner, never changed or deleted. cost_usd can't be negative.
create table public.ai_costs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('upload', 'question', 'other')),
  cost_usd numeric(10, 5) not null check (cost_usd >= 0),
  calls int not null default 1 check (calls >= 0),
  created_at timestamptz not null default now()
);
create index ai_costs_user_idx on public.ai_costs (user_id, created_at desc);
alter table public.ai_costs enable row level security;
create policy "Users read their costs" on public.ai_costs for select to authenticated using (user_id = auth.uid());
create policy "Users add their costs" on public.ai_costs for insert to authenticated with check (user_id = auth.uid());

