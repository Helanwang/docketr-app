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
