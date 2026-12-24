-- Rased production hardening: public projection, officer mutation guard, workflow integrity.
begin;

-- Report codes are unique across the source table and its public projection.
create unique index if not exists field_records_code_unique on public.field_records (code);

-- Public citizens read a dedicated, RLS-protected projection table.
-- This avoids exposing internal columns and avoids SECURITY DEFINER views.
create schema if not exists private;
grant usage on schema private to authenticated;

-- Create helpers before row triggers that depend on them.
create or replace function private.current_user_role()
returns text language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.is_active = true
  limit 1;
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(private.current_user_role() = 'admin', false);
$$;

create or replace function private.is_staff()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(private.current_user_role() in ('admin', 'field_officer'), false);
$$;

revoke all on function private.current_user_role() from public, anon;
revoke all on function private.is_admin() from public, anon;
revoke all on function private.is_staff() from public, anon;
grant execute on function private.current_user_role() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_staff() to authenticated;

create table if not exists public.public_field_records (
  id uuid primary key,
  code text not null unique,
  category text not null,
  title text not null,
  description text,
  municipality text not null,
  neighborhood text,
  street text,
  address text,
  lat double precision,
  lng double precision,
  status text not null,
  priority text not null,
  reported_at timestamptz not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  completed_at timestamptz,
  before_image text,
  after_image text,
  has_before_image boolean not null default false,
  has_after_image boolean not null default false,
  cleanliness_type text,
  lighting_fault_type text,
  lighting_axis text,
  affected_poles_count integer,
  tree_species text,
  planted_count integer,
  surviving_count integer,
  last_irrigation_date text,
  needs_maintenance boolean,
  maintenance_reason text
);
alter table public.public_field_records enable row level security;
revoke all on public.public_field_records from public;
grant select on public.public_field_records to anon, authenticated;
drop policy if exists public_field_records_read on public.public_field_records;
create policy public_field_records_read on public.public_field_records
for select to anon, authenticated using (true);

create or replace function private.sync_public_field_record()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.public_field_records where id = old.id;
    return old;
  end if;
  if new.visibility = 'wilaya' then
    insert into public.public_field_records (
      id,code,category,title,description,municipality,neighborhood,street,address,lat,lng,
      status,priority,reported_at,created_at,updated_at,completed_at,before_image,after_image,
      has_before_image,has_after_image,cleanliness_type,lighting_fault_type,lighting_axis,
      affected_poles_count,tree_species,planted_count,surviving_count,last_irrigation_date,
      needs_maintenance,maintenance_reason
    ) values (
      new.id,new.code,new.category,new.title,new.description,new.municipality,new.neighborhood,
      new.street,new.address,new.lat,new.lng,new.status,new.priority,new.reported_at,new.created_at,
      new.updated_at,new.completed_at,new.before_image,new.after_image,new.has_before_image,
      new.has_after_image,new.cleanliness_type,new.lighting_fault_type,new.lighting_axis,
      new.affected_poles_count,new.tree_species,new.planted_count,new.surviving_count,
      new.last_irrigation_date,new.needs_maintenance,new.maintenance_reason
    )
    on conflict (id) do update set
      code=excluded.code,category=excluded.category,title=excluded.title,description=excluded.description,
      municipality=excluded.municipality,neighborhood=excluded.neighborhood,street=excluded.street,
      address=excluded.address,lat=excluded.lat,lng=excluded.lng,status=excluded.status,
      priority=excluded.priority,reported_at=excluded.reported_at,created_at=excluded.created_at,
      updated_at=excluded.updated_at,completed_at=excluded.completed_at,before_image=excluded.before_image,
      after_image=excluded.after_image,has_before_image=excluded.has_before_image,
      has_after_image=excluded.has_after_image,cleanliness_type=excluded.cleanliness_type,
      lighting_fault_type=excluded.lighting_fault_type,lighting_axis=excluded.lighting_axis,
      affected_poles_count=excluded.affected_poles_count,tree_species=excluded.tree_species,
      planted_count=excluded.planted_count,surviving_count=excluded.surviving_count,
      last_irrigation_date=excluded.last_irrigation_date,needs_maintenance=excluded.needs_maintenance,
      maintenance_reason=excluded.maintenance_reason;
  else
    delete from public.public_field_records where id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.sync_public_field_record() from public, anon, authenticated;
drop trigger if exists sync_public_field_record on public.field_records;
create trigger sync_public_field_record
after insert or update or delete on public.field_records
for each row execute function private.sync_public_field_record();

insert into public.public_field_records (
  id,code,category,title,description,municipality,neighborhood,street,address,lat,lng,
  status,priority,reported_at,created_at,updated_at,completed_at,before_image,after_image,
  has_before_image,has_after_image,cleanliness_type,lighting_fault_type,lighting_axis,
  affected_poles_count,tree_species,planted_count,surviving_count,last_irrigation_date,
  needs_maintenance,maintenance_reason
)
select id,code,category,title,description,municipality,neighborhood,street,address,lat,lng,
  status,priority,reported_at,created_at,updated_at,completed_at,before_image,after_image,
  has_before_image,has_after_image,cleanliness_type,lighting_fault_type,lighting_axis,
  affected_poles_count,tree_species,planted_count,surviving_count,last_irrigation_date,
  needs_maintenance,maintenance_reason
from public.field_records where visibility = 'wilaya'
on conflict (id) do update set
  code=excluded.code,status=excluded.status,updated_at=excluded.updated_at,
  before_image=excluded.before_image,after_image=excluded.after_image,
  has_before_image=excluded.has_before_image,has_after_image=excluded.has_after_image,
  completed_at=excluded.completed_at;

-- Prevent anonymous clients from selecting internal table columns directly.
revoke select on public.field_records from anon, public;
revoke select (
  id, code, category, title, description, municipality, neighborhood, street, address,
  lat, lng, status, priority, reported_at, created_at, updated_at, completed_at,
  before_image, after_image, has_before_image, has_after_image,
  cleanliness_type, lighting_fault_type, lighting_axis, affected_poles_count,
  tree_species, planted_count, surviving_count, last_irrigation_date,
  needs_maintenance, maintenance_reason
) on public.field_records from anon;
drop policy if exists field_records_anon_public_read on public.field_records;
-- Authenticated staff can read only records they administer or are assigned.
drop policy if exists field_records_public_or_assigned_read on public.field_records;
drop policy if exists field_records_admin_or_assigned_read on public.field_records;
drop policy if exists field_records_anon_public_read on public.field_records;
create policy field_records_anon_public_read on public.field_records
for select to anon using (visibility = 'wilaya');
create policy field_records_admin_or_assigned_read
on public.field_records
for select
to authenticated
using (
  public.is_admin()
  or (
    public.current_user_role() = 'field_officer'
    and officer_id = (select auth.uid())
  )
);

-- Enforce field-officer write boundaries in PostgreSQL, not only in the UI.
create or replace function public.guard_field_officer_record_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  v_role := private.current_user_role();

  if v_role = 'field_officer' then
    if old.officer_id is distinct from (select auth.uid()) then
      raise exception 'Forbidden: record is not assigned to this officer'
        using errcode = '42501';
    end if;

    if new.id is distinct from old.id
      or new.code is distinct from old.code
      or new.category is distinct from old.category
      or new.title is distinct from old.title
      or new.description is distinct from old.description
      or new.municipality is distinct from old.municipality
      or new.neighborhood is distinct from old.neighborhood
      or new.street is distinct from old.street
      or new.address is distinct from old.address
      or new.lat is distinct from old.lat
      or new.lng is distinct from old.lng
      or new.priority is distinct from old.priority
      or new.assigned_team is distinct from old.assigned_team
      or new.officer_id is distinct from old.officer_id
      or new.owner_id is distinct from old.owner_id
      or new.reported_at is distinct from old.reported_at
      or new.created_at is distinct from old.created_at
      or new.notes is distinct from old.notes
      or new.admin_notes is distinct from old.admin_notes
      or new.visibility is distinct from old.visibility
      or new.before_image is distinct from old.before_image
      or new.has_before_image is distinct from old.has_before_image
      or new.cleanliness_type is distinct from old.cleanliness_type
      or new.lighting_fault_type is distinct from old.lighting_fault_type
      or new.lighting_axis is distinct from old.lighting_axis
      or new.affected_poles_count is distinct from old.affected_poles_count
      or new.tree_species is distinct from old.tree_species
      or new.planted_count is distinct from old.planted_count
      or new.surviving_count is distinct from old.surviving_count
      or new.last_irrigation_date is distinct from old.last_irrigation_date
      or new.needs_maintenance is distinct from old.needs_maintenance
      or new.maintenance_reason is distinct from old.maintenance_reason
    then
      raise exception 'Forbidden: field officer may only update workflow status and after-intervention evidence'
        using errcode = '42501';
    end if;

    if new.status not in ('in_progress', 'completed') then
      raise exception 'Invalid status transition for field officer'
        using errcode = '23514';
    end if;

    if new.has_after_image and nullif(trim(new.after_image), '') is null then
      raise exception 'After-intervention image path is required'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists a_guard_field_officer_record_update on public.field_records;
create trigger a_guard_field_officer_record_update
before update on public.field_records
for each row execute function public.guard_field_officer_record_update();

-- Keep completion timestamp consistent with the current workflow state.
create or replace function public.sync_field_record_completion()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.has_after_image then
    if nullif(trim(new.after_image), '') is null then
      raise exception 'After-intervention image path is required'
        using errcode = '23514';
    end if;
    if new.after_image not like ('field-officer-resolutions/' || new.id::text || '/%')
       and new.after_image not like ('admin-resolutions/' || new.id::text || '/%') then
      raise exception 'After-intervention image path does not belong to this report'
        using errcode = '23514';
    end if;
    if not exists (
      select 1 from storage.objects
      where bucket_id = 'rased-attachments' and name = new.after_image
    ) then
      raise exception 'After-intervention image must exist in private report storage'
        using errcode = '23514';
    end if;
  end if;

  if new.status = 'completed' then
    if nullif(trim(new.after_image), '') is null or not new.has_after_image then
      raise exception 'A report requires after-intervention evidence before completion'
        using errcode = '23514';
    end if;
    if tg_op = 'INSERT' or old.status is distinct from new.status or new.completed_at is null then
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists z_sync_field_record_completion on public.field_records;
create trigger z_sync_field_record_completion
before insert or update on public.field_records
for each row execute function public.sync_field_record_completion();

-- Repair stale completion timestamps left by earlier status reversals.
update public.field_records set completed_at = null
where status <> 'completed' and completed_at is not null;

revoke all on function public.guard_field_officer_record_update() from public, anon, authenticated;
revoke all on function public.sync_field_record_completion() from public, anon, authenticated;

-- Move authorization helpers out of the exposed API schema.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.current_user_role()
returns text language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.is_active = true
  limit 1;
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(private.current_user_role() = 'admin', false);
$$;

create or replace function private.is_staff()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(private.current_user_role() in ('admin', 'field_officer'), false);
$$;

revoke all on function private.current_user_role() from public, anon;
revoke all on function private.is_admin() from public, anon;
revoke all on function private.is_staff() from public, anon;
grant execute on function private.current_user_role() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_staff() to authenticated;

-- Rebind every staff policy to private helpers; remove the duplicate admin profile policy.
drop policy if exists audit_logs_admin_read on public.audit_logs;
create policy audit_logs_admin_read on public.audit_logs
for select to authenticated using (private.is_admin());

drop policy if exists field_records_admin_delete on public.field_records;
create policy field_records_admin_delete on public.field_records
for delete to authenticated using (private.is_admin());

drop policy if exists field_records_admin_update on public.field_records;
drop policy if exists field_records_assigned_officer_complete on public.field_records;
drop policy if exists field_records_staff_update on public.field_records;
create policy field_records_staff_update on public.field_records
for update to authenticated
using (
  private.is_admin()
  or (officer_id = (select auth.uid()) and private.current_user_role() = 'field_officer')
)
with check (
  private.is_admin()
  or (officer_id = (select auth.uid()) and private.current_user_role() = 'field_officer')
);

drop policy if exists field_records_admin_or_assigned_read on public.field_records;
create policy field_records_admin_or_assigned_read on public.field_records
for select to authenticated
using (
  private.is_admin()
  or (private.current_user_role() = 'field_officer' and officer_id = (select auth.uid()))
);

drop policy if exists moderation_rejections_admin_read on public.moderation_rejections;
create policy moderation_rejections_admin_read on public.moderation_rejections
for select to authenticated using (private.is_admin());

drop policy if exists profiles_admin_delete on public.profiles;
create policy profiles_admin_delete on public.profiles
for delete to authenticated using (private.is_admin());

drop policy if exists profiles_admin_insert on public.profiles;
create policy profiles_admin_insert on public.profiles
for insert to authenticated with check (private.is_admin());

drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
for update to authenticated using (private.is_admin()) with check (private.is_admin());

drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin on public.profiles
for select to authenticated using (id = (select auth.uid()) or private.is_admin());

drop policy if exists rased_admin_read_profiles on public.profiles;

drop policy if exists rased_attachments_admin_delete on storage.objects;
create policy rased_attachments_admin_delete on storage.objects
for delete to authenticated
using (bucket_id = 'rased-attachments' and private.is_admin());

drop policy if exists rased_attachments_admin_upload on storage.objects;
create policy rased_attachments_admin_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'rased-attachments'
  and private.is_admin()
  and (storage.foldername(name))[1] = 'admin-resolutions'
);

drop policy if exists rased_attachments_staff_read on storage.objects;
drop policy if exists rased_attachments_admin_read on storage.objects;
create policy rased_attachments_admin_read on storage.objects
for select to authenticated
using (bucket_id = 'rased-attachments' and private.is_admin());

drop policy if exists rased_attachments_assigned_officer_read on storage.objects;
create policy rased_attachments_assigned_officer_read on storage.objects
for select to authenticated
using (
  bucket_id = 'rased-attachments'
  and private.current_user_role() = 'field_officer'
  and exists (
    select 1
    from public.field_records fr
    where fr.id::text = (storage.foldername(name))[2]
      and fr.officer_id = (select auth.uid())
  )
);

-- The trigger guard uses the non-exposed helper as well.

-- Remove public RPC access to the legacy authorization helpers. SECURITY DEFINER
-- functions remain internal and are reached only through the RLS policies/triggers.
revoke all on function public.current_user_role() from public, anon, authenticated;
revoke all on function public.is_admin() from public, anon, authenticated;
revoke all on function public.is_staff() from public, anon, authenticated;
revoke all on function public.is_rased_admin() from public, anon, authenticated;

-- Persistent IP-hash rate limiting for public citizen submissions.
create table if not exists private.citizen_rate_limits (
  ip_hash text primary key check (length(ip_hash) = 64),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 0 and 1000),
  last_request_at timestamptz not null
);
revoke all on private.citizen_rate_limits from public, anon, authenticated, service_role;

create or replace function public.consume_citizen_rate_limit(
  p_ip_hash text,
  p_max_requests integer default 5,
  p_window_seconds integer default 900
)
returns boolean
language plpgsql
security definer
set search_path = private, pg_temp
as $$
declare
  v_count integer;
begin
  if p_ip_hash is null or length(p_ip_hash) <> 64
    or p_max_requests < 1 or p_max_requests > 30
    or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters' using errcode = '22023';
  end if;

  delete from private.citizen_rate_limits
  where window_started_at < now() - interval '2 days';

  insert into private.citizen_rate_limits(ip_hash, window_started_at, request_count, last_request_at)
  values (p_ip_hash, now(), 1, now())
  on conflict (ip_hash) do update
  set
    window_started_at = case
      when private.citizen_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
      then now() else private.citizen_rate_limits.window_started_at end,
    request_count = case
      when private.citizen_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
      then 1 else private.citizen_rate_limits.request_count + 1 end,
    last_request_at = now()
  returning request_count into v_count;

  return v_count <= p_max_requests;
end;
$$;
revoke all on function public.consume_citizen_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_citizen_rate_limit(text, integer, integer) to service_role;

commit;