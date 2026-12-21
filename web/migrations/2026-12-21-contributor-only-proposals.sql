-- Run this once in Supabase SQL Editor for an already-created Gia Phả OS database.
-- It prevents accounts with the "viewer" role from submitting proposals through the API.
create or replace function public.is_family_contributor(fid uuid)
returns boolean
language sql stable security definer
set search_path=public
as $$
  select exists(
    select 1 from public.family_settings f
    where f.id=fid and f.owner_id=auth.uid()
  ) or exists(
    select 1 from public.family_access a
    where a.family_id=fid and a.user_id=auth.uid() and a.role='contributor'
  )
$$;
alter function public.is_family_contributor(uuid) owner to postgres;

drop policy if exists "family submits proposals" on public.family_proposals;
drop policy if exists "contributors submit proposals" on public.family_proposals;
create policy "contributors submit proposals" on public.family_proposals
  for insert to authenticated
  with check(submitted_by=auth.uid() and public.is_family_contributor(family_id));
