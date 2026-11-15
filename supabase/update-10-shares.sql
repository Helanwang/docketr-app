-- Update 10: share links (send one answer or one document to someone, read-only, expiring).
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.

create table if not exists public.shares (
  id text primary key,                         -- the long random code in the link (can't be guessed)
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('answer', 'document')),
  title text not null,                         -- shown in your Shared links list
  payload jsonb not null,                      -- exactly what the link shows, nothing else
  expires_at timestamptz not null,
  revoked boolean not null default false,      -- "Turn off" sets this
  views integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.shares enable row level security;

-- You can see, create, change and delete only your own share links.
create policy "Users read their own shares" on public.shares for select to authenticated using (user_id = auth.uid());
create policy "Users add their own shares" on public.shares for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their own shares" on public.shares for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Users delete their own shares" on public.shares for delete to authenticated using (user_id = auth.uid());

-- Opening a link: anyone with the exact code gets that one share, only while it is on and
-- not expired. They can't list or search shares, and they never touch the documents table.
create or replace function public.open_share(share_id text)
returns table (kind text, title text, payload jsonb, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.shares s set views = s.views + 1
    where s.id = share_id and not s.revoked and s.expires_at > now();
  return query
    select s.kind, s.title, s.payload, s.expires_at from public.shares s
    where s.id = share_id and not s.revoked and s.expires_at > now();
end;
$$;

revoke all on function public.open_share(text) from public;
grant execute on function public.open_share(text) to anon, authenticated;
