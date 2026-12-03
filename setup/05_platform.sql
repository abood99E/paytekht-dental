-- =====================================================================
-- Paytekht Dental — accounts are issued by Paytekht, not self-registered.
-- Paytekht staff (platform_admins) create each clinic and its owner login from the console
-- (supabase/functions/platform-admin), then hand the email + password to the clinic.
-- The clinic owner then adds and manages their own staff (clinic-users function).
-- Run after 04_queue.sql.
-- =====================================================================

-- self-service clinic creation is closed
revoke all on function public.create_clinic(text, text, text) from public, anon, authenticated;

-- set up a new clinic for an already-created auth user (called only by the platform-admin function, as service_role)
create or replace function public._provision_clinic(p_uid uuid, p_clinic text, p_owner text, p_phone text, p_plan text, p_days int)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if length(trim(coalesce(p_clinic, ''))) < 2 then raise exception 'clinic_name_required'; end if;
  if p_plan not in ('trial','basic','pro','enterprise') then raise exception 'bad_plan'; end if;
  if exists (select 1 from profiles where id = p_uid and clinic_id is not null) then raise exception 'already_in_a_clinic'; end if;
  insert into clinics (name, phone, plan, paid_until)
    values (trim(p_clinic), coalesce(p_phone, ''), p_plan, now() + make_interval(days => greatest(1, least(coalesce(p_days, 14), 3660))))
    returning id into c;
  insert into profiles (id, clinic_id, full_name, role, phone, is_doctor)
    values (p_uid, c, coalesce(nullif(trim(p_owner), ''), 'Owner'), 'owner', coalesce(p_phone, ''), true)
    on conflict (id) do update set clinic_id = excluded.clinic_id, role = 'owner', full_name = excluded.full_name, is_active = true, is_doctor = true;
  insert into chairs (clinic_id, name, sort) values (c, 'كرسي 1', 1), (c, 'كرسي 2', 2);
  insert into stock_locations (clinic_id, name, kind) values (c, 'المخزن الرئيسي', 'store');
  insert into stock_locations (clinic_id, name, kind, doctor_id) values (c, coalesce(nullif(trim(p_owner), ''), 'Owner'), 'doctor', p_uid);
  insert into procedures (clinic_id, code, category, name_ar, name_en, price, sessions, duration_min, per_tooth, result_condition, lab_cost, protocol, sort)
    select c, code, category, name_ar, name_en, price, sessions, duration_min, per_tooth, result_condition, lab_cost, protocol, sort from procedure_templates;
  return c;
end $$;
revoke all on function public._provision_clinic(uuid, text, text, text, text, int) from public, anon, authenticated;
grant execute on function public._provision_clinic(uuid, text, text, text, text, int) to service_role;

-- the console's clinic list: owner login email + active staff count (Paytekht staff only)
create or replace function public.platform_clinics() returns table (
  id uuid, name text, phone text, plan text, status text, paid_until timestamptz, created_at timestamptz,
  owner_id uuid, owner_name text, owner_email text, users int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden'; end if;
  return query
    select c.id, c.name, c.phone, c.plan, c.status, c.paid_until, c.created_at,
           o.id, o.full_name, u.email::text,
           (select count(*)::int from profiles p where p.clinic_id = c.id and p.is_active)
    from clinics c
    left join lateral (select * from profiles p where p.clinic_id = c.id and p.role = 'owner' order by p.created_at limit 1) o on true
    left join auth.users u on u.id = o.id
    order by c.created_at desc;
end $$;
revoke all on function public.platform_clinics() from public, anon;
grant execute on function public.platform_clinics() to authenticated;
