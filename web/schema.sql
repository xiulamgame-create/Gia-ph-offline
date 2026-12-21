create extension if not exists pgcrypto;
create table if not exists public.family_settings(id uuid primary key default gen_random_uuid(),family_name text not null default 'Gia Phả Gia Đình',owner_id uuid not null references auth.users(id),created_at timestamptz not null default now());
create table if not exists public.family_access(family_id uuid not null references public.family_settings(id) on delete cascade,user_id uuid not null references auth.users(id) on delete cascade,role text not null default 'contributor' check(role in('contributor','viewer')),created_at timestamptz not null default now(),primary key(family_id,user_id));
create table if not exists public.family_members(id uuid primary key default gen_random_uuid(),family_id uuid not null references public.family_settings(id) on delete cascade,person jsonb not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table if not exists public.family_proposals(id uuid primary key default gen_random_uuid(),family_id uuid not null references public.family_settings(id) on delete cascade,submitted_by uuid not null references auth.users(id),action text not null check(action in('add','update','delete')),member_id uuid,proposed_person jsonb,old_person jsonb,status text not null default 'pending' check(status in('pending','approved','rejected')),owner_note text,created_at timestamptz not null default now(),reviewed_at timestamptz);
create table if not exists public.family_audit(id uuid primary key default gen_random_uuid(),family_id uuid not null references public.family_settings(id) on delete cascade,actor_id uuid not null references auth.users(id),action text not null,detail jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
alter table public.family_settings enable row level security;alter table public.family_access enable row level security;alter table public.family_members enable row level security;alter table public.family_proposals enable row level security;alter table public.family_audit enable row level security;
create or replace function public.is_family_member(fid uuid) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from family_settings f where f.id=fid and (f.owner_id=auth.uid() or exists(select 1 from family_access a where a.family_id=fid and a.user_id=auth.uid())))$$;
create or replace function public.is_family_owner(fid uuid) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from family_settings f where f.id=fid and f.owner_id=auth.uid())$$;
create policy "family settings visible to members" on public.family_settings for select to authenticated using(public.is_family_member(id));
create policy "owner creates family" on public.family_settings for insert to authenticated with check(owner_id=auth.uid());
create policy "owner updates family" on public.family_settings for update to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy "members read access list" on public.family_access for select to authenticated using(public.is_family_owner(family_id) or user_id=auth.uid());
create policy "owner manages access list" on public.family_access for all to authenticated using(public.is_family_owner(family_id)) with check(public.is_family_owner(family_id));
create policy "family reads tree" on public.family_members for select to authenticated using(public.is_family_member(family_id));
create policy "owner controls official tree" on public.family_members for all to authenticated using(public.is_family_owner(family_id)) with check(public.is_family_owner(family_id));
create policy "family submits proposals" on public.family_proposals for insert to authenticated with check(submitted_by=auth.uid() and public.is_family_member(family_id));
create policy "submitter and owner read proposals" on public.family_proposals for select to authenticated using(submitted_by=auth.uid() or public.is_family_owner(family_id));
create policy "only owner reviews proposals" on public.family_proposals for update to authenticated using(public.is_family_owner(family_id)) with check(public.is_family_owner(family_id));
create policy "owner reads audit" on public.family_audit for select to authenticated using(public.is_family_owner(family_id));
create policy "family writes audit" on public.family_audit for insert to authenticated with check(actor_id=auth.uid() and public.is_family_member(family_id));
-- Invite người thân qua Authentication > Users > Invite user, sau đó owner thêm:
-- insert into public.family_access(family_id,user_id,role) values('FAMILY_UUID','INVITED_USER_UUID','contributor');

-- Enforce read-only accounts at the database layer, not only in the browser UI.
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
create policy "contributors submit proposals" on public.family_proposals
  for insert to authenticated
  with check(submitted_by=auth.uid() and public.is_family_contributor(family_id));
