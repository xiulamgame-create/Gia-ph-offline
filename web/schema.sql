-- Gia Phả Gia Đình: chạy toàn bộ trong Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.family_settings (
  id uuid primary key default gen_random_uuid(),
  family_name text not null default 'Gia Phả Gia Đình',
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.family_settings(id) on delete cascade,
  person jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.family_proposals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.family_settings(id) on delete cascade,
  submitted_by uuid not null references auth.users(id),
  action text not null check (action in ('add','update','delete')),
  member_id uuid,
  proposed_person jsonb,
  old_person jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  owner_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create table if not exists public.family_audit (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.family_settings(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.family_settings enable row level security;
alter table public.family_members enable row level security;
alter table public.family_proposals enable row level security;
alter table public.family_audit enable row level security;
create or replace function public.is_family_member(fid uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from family_settings f where f.id=fid and (f.owner_id=auth.uid() or exists(select 1 from family_proposals p where p.family_id=fid and p.submitted_by=auth.uid())))
$$;
create or replace function public.is_family_owner(fid uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from family_settings f where f.id=fid and f.owner_id=auth.uid())
$$;
create policy "family readable by owner" on public.family_settings for select to authenticated using (owner_id=auth.uid());
create policy "owner creates family" on public.family_settings for insert to authenticated with check (owner_id=auth.uid());
create policy "owner manages family settings" on public.family_settings for update to authenticated using (owner_id=auth.uid()) with check (owner_id=auth.uid());
create policy "members read official tree" on public.family_members for select to authenticated using (public.is_family_owner(family_id) or public.is_family_member(family_id));
create policy "owner controls official tree" on public.family_members for all to authenticated using (public.is_family_owner(family_id)) with check (public.is_family_owner(family_id));
create policy "family can submit proposals" on public.family_proposals for insert to authenticated with check (submitted_by=auth.uid() and exists(select 1 from family_settings f where f.id=family_id));
create policy "submitter and owner read proposals" on public.family_proposals for select to authenticated using (submitted_by=auth.uid() or public.is_family_owner(family_id));
create policy "only owner reviews proposals" on public.family_proposals for update to authenticated using (public.is_family_owner(family_id)) with check (public.is_family_owner(family_id));
create policy "owner reads audit" on public.family_audit for select to authenticated using (public.is_family_owner(family_id));
create policy "authenticated audit insert" on public.family_audit for insert to authenticated with check (actor_id=auth.uid() and (public.is_family_owner(family_id) or public.is_family_member(family_id)));
-- Ghi chú: mời người thân bằng Supabase Authentication → Users → Invite user.
-- Sau khi tạo family_settings, thêm user được mời vào allow-list thành viên ở bản triển khai kế tiếp
-- nếu muốn khóa chặt việc tham gia theo mã mời; không bật đăng ký công khai.