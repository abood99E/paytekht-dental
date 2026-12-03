-- Paytekht Dental — full database setup. Paste ALL of this into Supabase → SQL Editor → New query → Run.

-- ===================== 01_schema.sql =====================
-- =====================================================================
--  Paytekht Dental — multi-clinic SaaS schema (Supabase / PostgreSQL)
--  Every clinic is a tenant. Every row carries clinic_id, filled automatically
--  from the signed-in user's profile; Row Level Security isolates clinics from
--  each other and enforces roles inside each clinic.
--  Roles: owner · doctor · secretary · assistant · accountant
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tenants
create table if not exists public.clinics (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text not null default '',
  address     text not null default '',
  currency    text not null default 'IQD' check (currency in ('IQD','USD')),
  settings    jsonb not null default '{"open":"10:00","close":"22:00","slot":15,"receipt_footer":""}',
  plan        text not null default 'trial' check (plan in ('trial','basic','pro','enterprise')),
  status      text not null default 'active' check (status in ('active','suspended')),
  paid_until  timestamptz not null default (now() + interval '14 days'),
  created_at  timestamptz not null default now()
);

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  clinic_id       uuid references public.clinics(id) on delete cascade,
  full_name       text not null default '',
  role            text not null default 'secretary' check (role in ('owner','doctor','secretary','assistant','accountant')),
  phone           text not null default '',
  color           text not null default '#2E4BD8',
  commission_pct  numeric(5,2) not null default 0,
  is_doctor       boolean not null default false,   -- an owner (or any role) who also treats patients
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers (security definer → readable under RLS)
create or replace function public.current_clinic() returns uuid
language sql stable security definer set search_path = public as $$
  select clinic_id from public.profiles where id = auth.uid() and is_active;
$$;

create or replace function public.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any(roles) from public.profiles where id = auth.uid() and is_active), false);
$$;

-- writes are allowed only while the clinic subscription is valid
create or replace function public.clinic_writable() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status = 'active' and paid_until > now() from public.clinics where id = public.current_clinic()), false);
$$;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------- global reference data (read-only for clinics)
create table if not exists public.procedure_templates (
  code text primary key, category text not null, name_ar text not null, name_en text not null,
  price numeric(14,2) not null default 0, sessions int not null default 1, duration_min int not null default 30,
  per_tooth boolean not null default true, result_condition text, lab_cost numeric(14,2) not null default 0,
  protocol jsonb not null default '[]', sort int not null default 100
);

create table if not exists public.supply_catalog (      -- Paytekht supplies clinics can add to their stock in one click
  sku text primary key, name text not null, name_ar text not null default '', category text not null default '',
  unit text not null default 'pcs', unit_cost numeric(14,2) not null default 0, currency text not null default 'IQD'
);

-- ---------------------------------------------------------------- clinic data
create table if not exists public.chairs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  name text not null, sort int not null default 1
);

create table if not exists public.procedures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  code text not null, category text not null default 'general',
  name_ar text not null, name_en text not null default '',
  price numeric(14,2) not null default 0,
  sessions int not null default 1 check (sessions between 1 and 50),
  duration_min int not null default 30,
  per_tooth boolean not null default true,
  result_condition text,
  lab_cost numeric(14,2) not null default 0,
  protocol jsonb not null default '[]',    -- [{session:1, title:"", steps:[""]}]
  materials jsonb not null default '[]',   -- [{item_id, qty}] deducted from the doctor's stock each session
  is_active boolean not null default true,
  sort int not null default 100,
  unique (clinic_id, code)
);

create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  file_no int,
  full_name text not null,
  phone text not null default '',
  gender text check (gender in ('m','f')),
  birth_date date,
  address text not null default '',
  allergies text not null default '',
  conditions text[] not null default '{}',
  medications text not null default '',
  notes text not null default '',
  referred_by text not null default '',
  created_at timestamptz not null default now(),
  unique (clinic_id, file_no)
);
create index if not exists patients_name_idx on public.patients (clinic_id, full_name);
create index if not exists patients_phone_idx on public.patients (clinic_id, phone);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid references public.profiles(id) on delete set null,
  chair_id uuid references public.chairs(id) on delete set null,
  starts_at timestamptz not null,
  duration_min int not null default 30 check (duration_min between 5 and 600),
  status text not null default 'scheduled' check (status in ('scheduled','confirmed','arrived','in_chair','done','no_show','cancelled')),
  reason text not null default '',
  item_id uuid,
  notes text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists appt_day_idx on public.appointments (clinic_id, starts_at);

create table if not exists public.tooth_conditions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  tooth int not null check (tooth between 11 and 85),
  surfaces text[] not null default '{}',
  condition text not null,
  note text not null default '',
  recorded_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.treatment_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid references public.profiles(id) on delete set null,
  title text not null default '',
  status text not null default 'proposed' check (status in ('proposed','accepted','in_progress','completed','cancelled')),
  discount numeric(14,2) not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.treatment_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  plan_id uuid not null references public.treatment_plans(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  procedure_id uuid references public.procedures(id) on delete set null,
  name text not null,
  tooth int,
  surfaces text[] not null default '{}',
  price numeric(14,2) not null default 0,
  sessions_total int not null default 1,
  sessions_done int not null default 0,
  status text not null default 'planned' check (status in ('planned','in_progress','done','cancelled')),
  doctor_id uuid references public.profiles(id) on delete set null,
  lab_cost numeric(14,2) not null default 0,
  notes text not null default '',
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid references public.profiles(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  item_id uuid references public.treatment_items(id) on delete set null,
  session_no int not null default 1,
  steps_done jsonb not null default '[]',
  notes text not null default '',
  materials jsonb not null default '[]',
  materials_cost numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  plan_id uuid references public.treatment_plans(id) on delete set null,
  amount numeric(14,2) not null check (amount <> 0),
  method text not null default 'cash' check (method in ('cash','card','transfer','other')),
  note text not null default '',
  received_by uuid default auth.uid(),
  paid_at timestamptz not null default now()
);

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  name text not null, sku text not null default '', category text not null default '',
  unit text not null default 'pcs', unit_cost numeric(14,2) not null default 0,
  min_qty numeric(14,2) not null default 0, is_active boolean not null default true
);

create table if not exists public.stock_locations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  name text not null,
  kind text not null default 'store' check (kind in ('store','doctor')),
  doctor_id uuid references public.profiles(id) on delete cascade
);

create table if not exists public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  location_id uuid not null references public.stock_locations(id) on delete cascade,
  qty numeric(14,2) not null check (qty <> 0),
  kind text not null check (kind in ('in','out','transfer','consume','adjust')),
  unit_cost numeric(14,2) not null default 0,
  ref uuid,
  note text not null default '',
  by_user uuid default auth.uid(),
  at timestamptz not null default now()
);
create index if not exists stock_item_idx on public.stock_moves (clinic_id, item_id, location_id);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  category text not null,
  amount numeric(14,2) not null check (amount > 0),
  spent_on date not null default current_date,
  note text not null default '',
  doctor_id uuid references public.profiles(id) on delete set null,
  by_user uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.lab_orders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  item_id uuid references public.treatment_items(id) on delete set null,
  doctor_id uuid references public.profiles(id) on delete set null,
  lab_name text not null, work text not null, shade text not null default '',
  cost numeric(14,2) not null default 0,
  status text not null default 'sent' check (status in ('sent','received','delivered','remake')),
  sent_at date not null default current_date, due_at date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid, at timestamptz not null default now(), actor uuid,
  tbl text not null, action text not null, row_id uuid, old_row jsonb, new_row jsonb
);

-- ---------------------------------------------------------------- triggers
create or replace function public.patient_file_no() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.file_no is null then
    perform pg_advisory_xact_lock(hashtext(new.clinic_id::text));
    select coalesce(max(file_no), 0) + 1 into new.file_no from public.patients where clinic_id = new.clinic_id;
  end if;
  return new;
end $$;
drop trigger if exists patients_file_no on public.patients;
create trigger patients_file_no before insert on public.patients for each row execute function public.patient_file_no();

-- every doctor automatically gets their own stock location (their drawer / cabinet)
create or replace function public.doctor_location() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role = 'doctor' or new.is_doctor) and new.clinic_id is not null
     and not exists (select 1 from public.stock_locations where doctor_id = new.id) then
    insert into public.stock_locations (clinic_id, name, kind, doctor_id) values (new.clinic_id, new.full_name, 'doctor', new.id);
  end if;
  return new;
end $$;
drop trigger if exists profiles_doctor_location on public.profiles;
create trigger profiles_doctor_location after insert or update of role, is_doctor on public.profiles
  for each row execute function public.doctor_location();

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (clinic_id, actor, tbl, action, row_id, old_row, new_row)
  values (coalesce(new.clinic_id, old.clinic_id), auth.uid(), tg_table_name, tg_op, coalesce(new.id, old.id),
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

-- owners can't extend their own subscription; plan/status/paid_until are platform-only
create or replace function public.guard_clinic_billing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_platform_admin() and
     (new.plan is distinct from old.plan or new.status is distinct from old.status or new.paid_until is distinct from old.paid_until) then
    raise exception 'billing fields are managed by Paytekht';
  end if;
  return new;
end $$;
drop trigger if exists clinics_guard on public.clinics;
create trigger clinics_guard before update on public.clinics for each row execute function public.guard_clinic_billing();

-- staff can't promote themselves or move to another clinic
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    if new.clinic_id is distinct from old.clinic_id then raise exception 'clinic cannot be changed'; end if;
    if new.id = auth.uid() and (new.role is distinct from old.role or new.is_active is distinct from old.is_active) then
      raise exception 'you cannot change your own role or status';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile();

-- ---------------------------------------------------------------- onboarding: a signed-up user creates their clinic
create or replace function public.create_clinic(p_clinic text, p_full_name text, p_phone text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.profiles where id = uid and clinic_id is not null) then raise exception 'already_in_a_clinic'; end if;
  if length(trim(coalesce(p_clinic,''))) < 2 then raise exception 'clinic_name_required'; end if;
  insert into public.clinics (name, phone) values (trim(p_clinic), coalesce(p_phone,'')) returning id into c;
  insert into public.profiles (id, clinic_id, full_name, role, phone)
  values (uid, c, coalesce(nullif(trim(p_full_name),''),'Owner'), 'owner', coalesce(p_phone,''))
  on conflict (id) do update set clinic_id = excluded.clinic_id, role = 'owner', full_name = excluded.full_name, is_active = true;
  update public.profiles set is_doctor = true where id = uid;
  insert into public.chairs (clinic_id, name, sort) values (c, 'كرسي 1', 1), (c, 'كرسي 2', 2);
  insert into public.stock_locations (clinic_id, name, kind) values (c, 'المخزن الرئيسي', 'store');
  insert into public.procedures (clinic_id, code, category, name_ar, name_en, price, sessions, duration_min, per_tooth, result_condition, lab_cost, protocol, sort)
    select c, code, category, name_ar, name_en, price, sessions, duration_min, per_tooth, result_condition, lab_cost, protocol, sort
    from public.procedure_templates;
  return c;
end $$;
revoke all on function public.create_clinic(text, text, text) from public, anon;
grant execute on function public.create_clinic(text, text, text) to authenticated;

-- ---------------------------------------------------------------- RLS
alter table public.clinics enable row level security;
alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.procedure_templates enable row level security;
alter table public.supply_catalog enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists clinics_read on public.clinics;
create policy clinics_read on public.clinics for select to authenticated
  using (id = public.current_clinic() or public.is_platform_admin());
drop policy if exists clinics_update on public.clinics;
create policy clinics_update on public.clinics for update to authenticated
  using ((id = public.current_clinic() and public.has_role('owner')) or public.is_platform_admin())
  with check ((id = public.current_clinic() and public.has_role('owner')) or public.is_platform_admin());

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or clinic_id = public.current_clinic() or public.is_platform_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((clinic_id = public.current_clinic() and public.has_role('owner')) or public.is_platform_admin())
  with check ((clinic_id = public.current_clinic() and public.has_role('owner')) or public.is_platform_admin());

drop policy if exists pa_self on public.platform_admins;
create policy pa_self on public.platform_admins for select to authenticated using (user_id = auth.uid());
drop policy if exists tpl_read on public.procedure_templates;
create policy tpl_read on public.procedure_templates for select to authenticated using (true);
drop policy if exists sup_read on public.supply_catalog;
create policy sup_read on public.supply_catalog for select to authenticated using (true);
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (clinic_id = public.current_clinic() and public.has_role('owner'));

-- uniform clinic-scoped policies: who reads, who writes, who deletes
create or replace function public._clinic_policies(tbl text, readers text[], writers text[], deleters text[], audited boolean default true)
returns void language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_read', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_insert', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_update', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_delete', tbl);
  execute format('create policy %I on public.%I for select to authenticated using (clinic_id = public.current_clinic() and public.has_role(variadic %L::text[]))', tbl || '_read', tbl, readers);
  execute format('create policy %I on public.%I for insert to authenticated with check (clinic_id = public.current_clinic() and public.clinic_writable() and public.has_role(variadic %L::text[]))', tbl || '_insert', tbl, writers);
  execute format('create policy %I on public.%I for update to authenticated using (clinic_id = public.current_clinic() and public.has_role(variadic %L::text[])) with check (clinic_id = public.current_clinic() and public.clinic_writable())', tbl || '_update', tbl, writers);
  execute format('create policy %I on public.%I for delete to authenticated using (clinic_id = public.current_clinic() and public.clinic_writable() and public.has_role(variadic %L::text[]))', tbl || '_delete', tbl, deleters);
  execute format('drop trigger if exists %I on public.%I', tbl || '_audit', tbl);
  if audited then
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', tbl || '_audit', tbl);
  end if;
end $$;

select public._clinic_policies('chairs',           '{owner,doctor,secretary,assistant,accountant}', '{owner}',                      '{owner}');
select public._clinic_policies('procedures',       '{owner,doctor,secretary,assistant,accountant}', '{owner}',                      '{owner}');
select public._clinic_policies('patients',         '{owner,doctor,secretary,assistant,accountant}', '{owner,doctor,secretary}',     '{owner}');
select public._clinic_policies('appointments',     '{owner,doctor,secretary,assistant,accountant}', '{owner,doctor,secretary}',     '{owner,secretary}');
select public._clinic_policies('tooth_conditions', '{owner,doctor,secretary,assistant}',            '{owner,doctor}',               '{owner,doctor}');
select public._clinic_policies('treatment_plans',  '{owner,doctor,secretary,assistant,accountant}', '{owner,doctor}',               '{owner,doctor}');
select public._clinic_policies('treatment_items',  '{owner,doctor,secretary,assistant,accountant}', '{owner,doctor}',               '{owner,doctor}');
select public._clinic_policies('visits',           '{owner,doctor,secretary,assistant,accountant}', '{owner,doctor}',               '{owner}');
select public._clinic_policies('payments',         '{owner,doctor,secretary,accountant}',           '{owner,secretary,accountant}', '{owner}');
select public._clinic_policies('inventory_items',  '{owner,doctor,secretary,assistant,accountant}', '{owner,assistant}',            '{owner}');
select public._clinic_policies('stock_locations',  '{owner,doctor,secretary,assistant,accountant}', '{owner,assistant}',            '{owner}');
select public._clinic_policies('stock_moves',      '{owner,doctor,assistant,accountant}',           '{owner,doctor,assistant}',     '{owner}', false);
select public._clinic_policies('expenses',         '{owner,accountant}',                            '{owner,accountant,secretary}', '{owner,accountant}');
select public._clinic_policies('lab_orders',       '{owner,doctor,secretary,assistant,accountant}', '{owner,doctor,secretary}',     '{owner,doctor}');

-- doctors may only change their own appointments and clinical records
drop policy if exists appointments_update on public.appointments;
create policy appointments_update on public.appointments for update to authenticated
  using (clinic_id = public.current_clinic() and (public.has_role('owner','secretary') or (public.has_role('doctor') and doctor_id = auth.uid())))
  with check (clinic_id = public.current_clinic() and public.clinic_writable());
drop policy if exists treatment_items_update on public.treatment_items;
create policy treatment_items_update on public.treatment_items for update to authenticated
  using (clinic_id = public.current_clinic() and (public.has_role('owner') or (public.has_role('doctor') and (doctor_id = auth.uid() or doctor_id is null))))
  with check (clinic_id = public.current_clinic() and public.clinic_writable());
-- doctors consume only from their own stock (assistants/owners: any location)
drop policy if exists stock_moves_insert on public.stock_moves;
create policy stock_moves_insert on public.stock_moves for insert to authenticated with check (
  clinic_id = public.current_clinic() and public.clinic_writable() and (
    public.has_role('owner','assistant') or
    (public.has_role('doctor') and kind = 'consume' and qty < 0 and
     location_id in (select id from public.stock_locations where doctor_id = auth.uid()))));

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;

-- realtime: calendar and patient screens update live on every device
do $$ declare t text; begin
  foreach t in array array['appointments','patients','treatment_items','payments','stock_moves','lab_orders'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null; end;
  end loop;
end $$;

-- ===================== 02_reference.sql =====================
-- Generated by scripts/gen-seed.mjs from app/js/catalog.js — reference data shared by all clinics
begin;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('EXAM','diagnosis','كشفية وفحص','Examination & consultation',10000,1,15,false,null,0,'[{"session":1,"title":{"ar":"الفحص","en":"Examination"},"steps":[{"ar":"أخذ التاريخ الطبي والأدوية","en":"Medical history & medications"},{"ar":"فحص سريري خارج وداخل الفم","en":"Extra/intra-oral exam"},{"ar":"تسجيل حالة الأسنان بالمخطط","en":"Chart existing conditions"},{"ar":"شرح خطة العلاج والسعر للمريض","en":"Explain treatment plan & fees"}]}]'::jsonb,10)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('XRAY-PA','diagnosis','أشعة صغيرة (PA)','Periapical X-ray',5000,1,10,true,null,0,'[{"session":1,"title":{"ar":"التصوير","en":"Imaging"},"steps":[{"ar":"واقي الرصاص","en":"Lead apron"},{"ar":"وضع الحساس وتصوير","en":"Position sensor & expose"},{"ar":"حفظ الصورة بملف المريض","en":"Save image to patient file"}]}]'::jsonb,20)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('OPG','diagnosis','أشعة بانوراما (OPG)','Panoramic X-ray (OPG)',20000,1,10,false,null,0,'[{"session":1,"title":{"ar":"التصوير","en":"Imaging"},"steps":[{"ar":"إزالة المعادن والإكسسوارات","en":"Remove metal objects"},{"ar":"تثبيت الرأس وتصوير","en":"Position head & expose"},{"ar":"قراءة الصورة وتسجيل الملاحظات","en":"Read & record findings"}]}]'::jsonb,30)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('SCALE','preventive','تنظيف وتلميع (Scaling)','Scaling & polishing',35000,1,45,false,null,0,'[{"session":1,"title":{"ar":"التنظيف","en":"Cleaning"},"steps":[{"ar":"مضمضة كلورهكسيدين","en":"Chlorhexidine rinse"},{"ar":"إزالة الجير بالألتراسونك","en":"Ultrasonic scaling"},{"ar":"تلميع بالمعجون والفرشاة","en":"Polish with prophy paste"},{"ar":"تعليمات العناية المنزلية","en":"Home-care instructions"}]}]'::jsonb,40)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('FLUOR','preventive','فلورايد موضعي','Topical fluoride',20000,1,15,false,null,0,'[{"session":1,"title":{"ar":"التطبيق","en":"Application"},"steps":[{"ar":"تنظيف وتجفيف الأسنان","en":"Clean & dry teeth"},{"ar":"وضع جل الفلورايد بالقالب 4 دقائق","en":"Apply APF gel in tray, 4 min"},{"ar":"منع الأكل والشرب 30 دقيقة","en":"No food/drink for 30 min"}]}]'::jsonb,50)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('SEAL','preventive','سيلنت شقوق','Fissure sealant',15000,1,20,true,'sealant',0,'[{"session":1,"title":{"ar":"التطبيق","en":"Application"},"steps":[{"ar":"عزل السن","en":"Isolate tooth"},{"ar":"حامض 15 ثانية وغسل وتجفيف","en":"Etch 15 s, rinse, dry"},{"ar":"وضع السيلنت وتصليب ضوئي 20 ثانية","en":"Apply sealant, light-cure 20 s"},{"ar":"فحص الإطباق","en":"Check occlusion"}]}]'::jsonb,60)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('COMP-1','restorative','حشوة تجميلية (كومبوزت) سطح واحد','Composite filling – 1 surface',35000,1,30,true,'filled',0,'[{"session":1,"title":{"ar":"الحشوة","en":"Restoration"},"steps":[{"ar":"تخدير موضعي حسب الحاجة","en":"Local anaesthesia if needed"},{"ar":"إزالة التسوس (Reveal للتأكد)","en":"Caries removal (verify with Reveal)"},{"ar":"عزل بالقطن أو الرابر دام","en":"Isolation (cotton / rubber dam)"},{"ar":"حامض + بوند وتصليب","en":"Etch + bond, cure"},{"ar":"وضع الكومبوزت طبقات وتصليب","en":"Incremental composite, cure"},{"ar":"تشطيب وتلميع وفحص الإطباق","en":"Finish, polish, check bite"}]}]'::jsonb,70)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('COMP-2','restorative','حشوة كومبوزت سطحين أو أكثر','Composite filling – 2+ surfaces',45000,1,45,true,'filled',0,'[{"session":1,"title":{"ar":"الحشوة","en":"Restoration"},"steps":[{"ar":"تخدير موضعي","en":"Local anaesthesia"},{"ar":"إزالة التسوس","en":"Caries removal"},{"ar":"ماتريكس وويدج","en":"Matrix band & wedge"},{"ar":"حامض + بوند وتصليب","en":"Etch + bond, cure"},{"ar":"بناء الجدار الجانبي ثم الكومبوزت","en":"Build proximal wall, then composite"},{"ar":"تشطيب وتلميع وفحص الإطباق والخيط","en":"Finish, polish, check contact & bite"}]}]'::jsonb,80)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('COMP-ANT','restorative','حشوة تجميلية أمامية','Anterior composite (aesthetic)',50000,1,45,true,'filled',0,'[{"session":1,"title":{"ar":"الحشوة","en":"Restoration"},"steps":[{"ar":"اختيار اللون بالضوء الطبيعي","en":"Shade selection in daylight"},{"ar":"تحضير وحافة مشطوفة","en":"Preparation with bevel"},{"ar":"حامض + بوند","en":"Etch + bond"},{"ar":"طبقات مينا وعاج","en":"Dentine & enamel layering"},{"ar":"تشكيل وتلميع عالي","en":"Contour & high polish"}]}]'::jsonb,90)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('GIC','restorative','حشوة كلاس آيونومر','Glass ionomer filling',25000,1,25,true,'filled',0,'[{"session":1,"title":{"ar":"الحشوة","en":"Restoration"},"steps":[{"ar":"إزالة التسوس","en":"Caries removal"},{"ar":"كونديشنر وغسل","en":"Condition & rinse"},{"ar":"خلط ووضع المادة","en":"Mix & place GIC"},{"ar":"حماية بالفارنيش","en":"Protect with varnish"}]}]'::jsonb,100)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('TEMP','restorative','حشوة مؤقتة','Temporary filling',10000,1,15,true,'temp',0,'[{"session":1,"title":{"ar":"الحشوة المؤقتة","en":"Temporary"},"steps":[{"ar":"تنظيف وتجفيف الحفرة","en":"Clean & dry cavity"},{"ar":"وضع الحشوة المؤقتة","en":"Place temporary"},{"ar":"تعليمات: لا مضغ قوي على السن","en":"Instruct: avoid hard chewing"}]}]'::jsonb,110)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('RCT-ANT','endo','علاج عصب أمامي','Root canal – anterior',100000,2,45,true,'rct',0,'[{"session":1,"title":{"ar":"الفتح والتنظيف","en":"Access & cleaning"},"steps":[{"ar":"أشعة تشخيصية","en":"Diagnostic X-ray"},{"ar":"تخدير وعزل بالرابر دام","en":"Anaesthesia & rubber dam"},{"ar":"فتح الحجرة وتحديد القناة","en":"Access & locate canal"},{"ar":"تحديد الطول العامل (أبكس لوكيتر + أشعة)","en":"Working length (apex locator + X-ray)"},{"ar":"تحضير ميكانيكي مع غسل هايبوكلورايت و EDTA","en":"Shaping with NaOCl & EDTA irrigation"},{"ar":"حشو كالسيوم وحشوة مؤقتة","en":"Ca(OH)₂ dressing & temporary"}]},{"session":2,"title":{"ar":"الحشو النهائي","en":"Obturation"},"steps":[{"ar":"إزالة المؤقتة والكالسيوم","en":"Remove temporary & dressing"},{"ar":"غسل نهائي كلورهكسيدين وتجفيف بالبيبر بوينت","en":"Final CHX rinse, dry with paper points"},{"ar":"تجربة الكون الرئيسي بالأشعة","en":"Master cone X-ray"},{"ar":"حشو القناة بالسيلر والكوتا","en":"Obturate with sealer & gutta-percha"},{"ar":"حشوة نهائية وأشعة ختامية","en":"Coronal seal & final X-ray"}]}]'::jsonb,120)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('RCT-PRE','endo','علاج عصب ضاحك','Root canal – premolar',125000,2,60,true,'rct',0,'[{"session":1,"title":{"ar":"الفتح والتنظيف","en":"Access & cleaning"},"steps":[{"ar":"أشعة تشخيصية","en":"Diagnostic X-ray"},{"ar":"تخدير وعزل","en":"Anaesthesia & isolation"},{"ar":"فتح وتحديد القنوات (1-2)","en":"Access & locate 1–2 canals"},{"ar":"الطول العامل لكل قناة","en":"Working length per canal"},{"ar":"تحضير روتاري + غسل","en":"Rotary shaping + irrigation"},{"ar":"كالسيوم وحشوة مؤقتة","en":"Dressing & temporary"}]},{"session":2,"title":{"ar":"الحشو النهائي","en":"Obturation"},"steps":[{"ar":"إزالة المؤقتة","en":"Remove temporary"},{"ar":"غسل نهائي وتجفيف","en":"Final rinse & dry"},{"ar":"أشعة الكون الرئيسي","en":"Master cone X-ray"},{"ar":"حشو القنوات","en":"Obturation"},{"ar":"حشوة نهائية وأشعة ختامية","en":"Coronal seal & final X-ray"},{"ar":"توصية بالتلبيس","en":"Recommend crown"}]}]'::jsonb,130)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('RCT-MOL','endo','علاج عصب ضرس','Root canal – molar',175000,3,60,true,'rct',0,'[{"session":1,"title":{"ar":"الفتح وتخفيف الألم","en":"Access & pain relief"},"steps":[{"ar":"أشعة تشخيصية","en":"Diagnostic X-ray"},{"ar":"تخدير وعزل بالرابر دام","en":"Anaesthesia & rubber dam"},{"ar":"فتح الحجرة وإزالة اللب","en":"Access & pulp extirpation"},{"ar":"تحديد القنوات (3-4) وفحص MB2","en":"Locate 3–4 canals, check MB2"},{"ar":"غسل وحشوة كالسيوم ومؤقتة","en":"Irrigate, dressing & temporary"}]},{"session":2,"title":{"ar":"التحضير الكامل","en":"Shaping"},"steps":[{"ar":"الطول العامل لكل قناة","en":"Working length per canal"},{"ar":"تحضير روتاري كامل","en":"Full rotary shaping"},{"ar":"غسل هايبوكلورايت + EDTA بالتناوب","en":"Alternate NaOCl + EDTA"},{"ar":"كالسيوم ومؤقتة","en":"Dressing & temporary"}]},{"session":3,"title":{"ar":"الحشو النهائي","en":"Obturation"},"steps":[{"ar":"غسل نهائي كلورهكسيدين","en":"Final CHX rinse"},{"ar":"أشعة الكونات","en":"Cone-fit X-ray"},{"ar":"حشو القنوات","en":"Obturation"},{"ar":"حشوة نهائية وأشعة","en":"Coronal seal & final X-ray"},{"ar":"توصية بالتلبيس","en":"Recommend crown"}]}]'::jsonb,140)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('RE-RCT','endo','إعادة علاج عصب','Root canal re-treatment',225000,3,75,true,'rct',0,'[{"session":1,"title":{"ar":"إزالة الحشو القديم","en":"Remove old filling"},"steps":[{"ar":"أشعة وتقييم","en":"X-ray & assessment"},{"ar":"إزالة التاج/الحشوة","en":"Remove crown/filling"},{"ar":"إذابة الكوتا بالمذيب (Carvene)","en":"Dissolve gutta-percha (Carvene)"},{"ar":"كالسيوم ومؤقتة","en":"Dressing & temporary"}]},{"session":2,"title":{"ar":"التحضير والتعقيم","en":"Shaping & disinfection"},"steps":[{"ar":"الطول العامل","en":"Working length"},{"ar":"تحضير وغسل مكثف","en":"Shaping & intensive irrigation"},{"ar":"كالسيوم مع يودوفورم","en":"Iodoform Ca(OH)₂ dressing"}]},{"session":3,"title":{"ar":"الحشو النهائي","en":"Obturation"},"steps":[{"ar":"غسل نهائي وتجفيف","en":"Final rinse & dry"},{"ar":"حشو بايوسيراميك","en":"Bioceramic obturation"},{"ar":"حشوة نهائية وأشعة","en":"Coronal seal & X-ray"}]}]'::jsonb,150)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('PULPOT','pedo','بتر اللب (أطفال)','Pulpotomy (primary tooth)',40000,1,30,true,'pulpotomy',0,'[{"session":1,"title":{"ar":"بتر اللب","en":"Pulpotomy"},"steps":[{"ar":"تخدير وعزل","en":"Anaesthesia & isolation"},{"ar":"إزالة سقف الحجرة واللب التاجي","en":"Remove roof & coronal pulp"},{"ar":"فورموكريزول 5 دقائق أو MTA","en":"Formocresol 5 min or MTA"},{"ar":"زنك أوكسايد أوجينول","en":"ZOE base"},{"ar":"حشوة نهائية أو تاج ستيل","en":"Final restoration / SS crown"}]}]'::jsonb,160)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('EXT','surgery','قلع بسيط','Simple extraction',25000,1,20,true,'missing',0,'[{"session":1,"title":{"ar":"القلع","en":"Extraction"},"steps":[{"ar":"مراجعة التاريخ الطبي (مميعات، سكر، ضغط)","en":"Check history (anticoagulants, diabetes, BP)"},{"ar":"تخدير","en":"Anaesthesia"},{"ar":"فصل اللثة والتخلخل بالإيليفيتر","en":"Luxate with elevator"},{"ar":"القلع بالكلابة","en":"Extract with forceps"},{"ar":"تنظيف السنخ وضغط بالشاش","en":"Curette socket, gauze pressure"},{"ar":"تعليمات ما بعد القلع","en":"Post-op instructions"}]}]'::jsonb,170)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('EXT-SURG','surgery','قلع جراحي','Surgical extraction',75000,1,45,true,'missing',0,'[{"session":1,"title":{"ar":"القلع الجراحي","en":"Surgical extraction"},"steps":[{"ar":"مراجعة الأشعة والتاريخ الطبي","en":"Review X-ray & history"},{"ar":"تخدير","en":"Anaesthesia"},{"ar":"شق ورفع شريحة","en":"Incision & flap"},{"ar":"إزالة عظم/تقسيم السن","en":"Bone removal / sectioning"},{"ar":"القلع والغسل بالسلاين","en":"Extract & saline irrigation"},{"ar":"خياطة","en":"Suturing"},{"ar":"وصفة وتعليمات وموعد فك الخياطة","en":"Prescription, instructions, suture removal date"}]}]'::jsonb,180)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('EXT-WIS','surgery','قلع ضرس عقل مطمور','Impacted wisdom tooth',150000,2,60,true,'missing',0,'[{"session":1,"title":{"ar":"الجراحة","en":"Surgery"},"steps":[{"ar":"أشعة بانوراما وتقييم العصب","en":"OPG & nerve assessment"},{"ar":"تخدير عصبي","en":"Nerve block"},{"ar":"شريحة وإزالة عظم","en":"Flap & bone removal"},{"ar":"تقسيم وقلع","en":"Section & extract"},{"ar":"غسل وخياطة","en":"Irrigate & suture"},{"ar":"وصفة مضاد وتسكين","en":"Antibiotic & analgesic Rx"}]},{"session":2,"title":{"ar":"المراجعة وفك الخياطة","en":"Review & suture removal"},"steps":[{"ar":"فحص الجرح","en":"Inspect wound"},{"ar":"فك الخياطة","en":"Remove sutures"},{"ar":"تعليمات","en":"Instructions"}]}]'::jsonb,190)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('EXT-PRIM','pedo','قلع سن لبني','Primary tooth extraction',15000,1,15,true,'missing',0,'[{"session":1,"title":{"ar":"القلع","en":"Extraction"},"steps":[{"ar":"تهيئة الطفل نفسياً","en":"Behaviour management"},{"ar":"تخدير موضعي","en":"Topical + local anaesthesia"},{"ar":"القلع","en":"Extract"},{"ar":"شاش وتعليمات للأهل","en":"Gauze & instructions to parent"}]}]'::jsonb,200)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('POST','prostho','وتد وبناء (Post & Core)','Post & core',50000,1,40,true,'post',0,'[{"session":1,"title":{"ar":"الوتد والبناء","en":"Post & core"},"steps":[{"ar":"إزالة الكوتا لطول الوتد","en":"Remove GP to post length"},{"ar":"تجربة الوتد بالأشعة","en":"Post try-in X-ray"},{"ar":"تثبيت بالسمنت الراتنجي","en":"Cement with resin cement"},{"ar":"بناء الكور","en":"Core build-up"}]}]'::jsonb,210)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('CROWN-ZR','prostho','تاج زيركون','Zirconia crown',150000,2,60,true,'crown',50000,'[{"session":1,"title":{"ar":"التحضير والطبعة","en":"Preparation & impression"},"steps":[{"ar":"اختيار اللون","en":"Shade selection"},{"ar":"تخدير وتحضير السن","en":"Anaesthesia & preparation"},{"ar":"خيط لثة (Hemostal)","en":"Retraction cord (Hemostal)"},{"ar":"طبعة نهائية","en":"Final impression"},{"ar":"تاج مؤقت (OraTemp)","en":"Temporary crown (OraTemp)"},{"ar":"إرسال للمختبر","en":"Send to lab"}]},{"session":2,"title":{"ar":"التجربة والتثبيت","en":"Try-in & cementation"},"steps":[{"ar":"إزالة المؤقت والتنظيف","en":"Remove temporary & clean"},{"ar":"تجربة الحواف والإطباق","en":"Check margins & occlusion"},{"ar":"موافقة المريض على الشكل واللون","en":"Patient approves look & shade"},{"ar":"تثبيت بالسمنت","en":"Cementation"},{"ar":"إزالة الزوائد وفحص نهائي","en":"Remove excess & final check"}]}]'::jsonb,220)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('CROWN-PFM','prostho','تاج بورسلين على معدن','PFM crown',90000,2,60,true,'crown',30000,'[{"session":1,"title":{"ar":"التحضير والطبعة","en":"Preparation & impression"},"steps":[{"ar":"اختيار اللون","en":"Shade selection"},{"ar":"تحضير السن","en":"Preparation"},{"ar":"طبعة","en":"Impression"},{"ar":"تاج مؤقت","en":"Temporary crown"}]},{"session":2,"title":{"ar":"التثبيت","en":"Cementation"},"steps":[{"ar":"تجربة وفحص","en":"Try-in"},{"ar":"تثبيت بالسمنت","en":"Cement"},{"ar":"فحص الإطباق","en":"Check occlusion"}]}]'::jsonb,230)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('VENEER','cosmetic','فينير إي ماكس','E-max veneer',200000,2,60,true,'veneer',70000,'[{"session":1,"title":{"ar":"التصميم والتحضير","en":"Design & preparation"},"steps":[{"ar":"صور وتصميم الابتسامة","en":"Photos & smile design"},{"ar":"موك أب وموافقة المريض","en":"Mock-up & patient approval"},{"ar":"تحضير بسيط للمينا","en":"Minimal enamel prep"},{"ar":"طبعة واختيار اللون","en":"Impression & shade"},{"ar":"فينير مؤقت","en":"Temporary veneers"}]},{"session":2,"title":{"ar":"الإلصاق","en":"Bonding"},"steps":[{"ar":"تجربة باللاصق التجريبي","en":"Try-in paste"},{"ar":"حامض للفينير والسن + سيلان","en":"Etch veneer & tooth + silane"},{"ar":"إلصاق بالسمنت الراتنجي","en":"Bond with resin cement"},{"ar":"تنظيف وتلميع وفحص","en":"Clean, polish & check"}]}]'::jsonb,240)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('BRIDGE','prostho','جسر زيركون (للوحدة)','Zirconia bridge (per unit)',150000,2,60,true,'bridge',50000,'[{"session":1,"title":{"ar":"التحضير والطبعة","en":"Preparation & impression"},"steps":[{"ar":"تحضير الدعامات","en":"Prepare abutments"},{"ar":"طبعة وتسجيل عضة","en":"Impression & bite record"},{"ar":"جسر مؤقت","en":"Temporary bridge"}]},{"session":2,"title":{"ar":"التثبيت","en":"Cementation"},"steps":[{"ar":"تجربة الجسر","en":"Try-in"},{"ar":"تثبيت","en":"Cement"},{"ar":"تعليم تنظيف تحت الجسر","en":"Teach under-bridge cleaning"}]}]'::jsonb,250)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('IMPLANT','implant','زراعة سن (كاملة مع التاج)','Dental implant (incl. crown)',750000,4,60,true,'implant',75000,'[{"session":1,"title":{"ar":"الجراحة ووضع الزرعة","en":"Surgery & fixture placement"},"steps":[{"ar":"أشعة CBCT وتخطيط","en":"CBCT & planning"},{"ar":"تعقيم كامل وتخدير","en":"Full asepsis & anaesthesia"},{"ar":"شق وتحضير العظم بالتسلسل","en":"Incision & sequential drilling"},{"ar":"وضع الزرعة بعزم مناسب","en":"Place fixture at proper torque"},{"ar":"خياطة ووصفة","en":"Suture & prescription"},{"ar":"تسجيل رقم وحجم الزرعة","en":"Record implant lot & size"}]},{"session":2,"title":{"ar":"المراجعة بعد أسبوع","en":"1-week review"},"steps":[{"ar":"فحص الجرح وفك الخياطة","en":"Wound check & suture removal"}]},{"session":3,"title":{"ar":"الكشف والطبعة (بعد 3 أشهر)","en":"Uncovering & impression (3 months)"},"steps":[{"ar":"أشعة تأكيد الالتحام","en":"Osseointegration X-ray"},{"ar":"هيلنك أبتمنت","en":"Healing abutment"},{"ar":"طبعة الزرعة","en":"Implant impression"},{"ar":"إرسال للمختبر","en":"Send to lab"}]},{"session":4,"title":{"ar":"تركيب التاج","en":"Crown delivery"},"steps":[{"ar":"تركيب الأبتمنت بالعزم","en":"Torque abutment"},{"ar":"تثبيت التاج","en":"Cement/screw crown"},{"ar":"فحص الإطباق وأشعة","en":"Occlusion & X-ray"},{"ar":"تعليمات العناية","en":"Maintenance instructions"}]}]'::jsonb,260)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('DENT-CD','prostho','طقم كامل (فك واحد)','Complete denture (per arch)',300000,5,45,false,null,100000,'[{"session":1,"title":{"ar":"الطبعة الأولية","en":"Primary impression"},"steps":[{"ar":"طبعة كومباوند/ألجينيت","en":"Compound/alginate impression"},{"ar":"طلب صينية خاصة","en":"Order special tray"}]},{"session":2,"title":{"ar":"الطبعة النهائية","en":"Final impression"},"steps":[{"ar":"تشكيل الحواف","en":"Border moulding"},{"ar":"طبعة نهائية (Hiflex paste)","en":"Final impression (Hiflex paste)"}]},{"session":3,"title":{"ar":"تسجيل العضة","en":"Jaw relation"},"steps":[{"ar":"بيس بليت وشمع","en":"Base plate & wax rims"},{"ar":"تحديد البعد العمودي والعضة","en":"Vertical dimension & bite"},{"ar":"اختيار شكل ولون الأسنان","en":"Select tooth mould & shade"}]},{"session":4,"title":{"ar":"التجربة","en":"Try-in"},"steps":[{"ar":"تجربة الشمع بالفم","en":"Wax try-in"},{"ar":"موافقة المريض","en":"Patient approval"}]},{"session":5,"title":{"ar":"التسليم","en":"Delivery"},"steps":[{"ar":"تسليم الطقم وتعديل","en":"Deliver & adjust"},{"ar":"تعليمات العناية والمراجعة","en":"Care instructions & review"}]}]'::jsonb,270)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('DENT-PD','prostho','طقم جزئي أكريلك','Partial denture (acrylic)',200000,3,40,false,null,60000,'[{"session":1,"title":{"ar":"الطبعة","en":"Impression"},"steps":[{"ar":"طبعة ألجينيت للفكين","en":"Alginate impressions"},{"ar":"اختيار اللون","en":"Shade"}]},{"session":2,"title":{"ar":"التجربة","en":"Try-in"},"steps":[{"ar":"تجربة الشمع والعضة","en":"Wax try-in & bite"}]},{"session":3,"title":{"ar":"التسليم","en":"Delivery"},"steps":[{"ar":"تسليم وتعديل","en":"Deliver & adjust"},{"ar":"تعليمات","en":"Instructions"}]}]'::jsonb,280)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('WHITEN','cosmetic','تبييض بالعيادة','In-office whitening',150000,1,75,false,null,0,'[{"session":1,"title":{"ar":"التبييض","en":"Whitening"},"steps":[{"ar":"تسجيل اللون قبل","en":"Record shade before"},{"ar":"تنظيف سطحي","en":"Surface cleaning"},{"ar":"حاجز اللثة الضوئي","en":"Light-cured gingival barrier"},{"ar":"3 دورات جل التبييض","en":"3 bleaching gel cycles"},{"ar":"تسجيل اللون بعد وتعليمات (لا ملونات 48 ساعة)","en":"Record shade after; no staining food 48 h"}]}]'::jsonb,290)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('GINGIV','perio','قص لثة (لكل ربع)','Gingivectomy (per quadrant)',75000,1,45,false,null,0,'[{"session":1,"title":{"ar":"قص اللثة","en":"Gingivectomy"},"steps":[{"ar":"تخدير","en":"Anaesthesia"},{"ar":"تحديد نقاط النزيف","en":"Mark bleeding points"},{"ar":"قص بالمشرط أو الليزر","en":"Excise with blade/laser"},{"ar":"إيقاف النزيف (Hemostal)","en":"Haemostasis (Hemostal)"},{"ar":"ضماد لثة وتعليمات","en":"Periodontal pack & instructions"}]}]'::jsonb,300)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('SPACE-M','pedo','حافظ مسافة','Space maintainer',60000,2,30,true,null,20000,'[{"session":1,"title":{"ar":"الطبعة","en":"Impression"},"steps":[{"ar":"اختيار الحلقة","en":"Band selection"},{"ar":"طبعة","en":"Impression"}]},{"session":2,"title":{"ar":"التثبيت","en":"Cementation"},"steps":[{"ar":"تجربة","en":"Try-in"},{"ar":"تثبيت بالكلاس آيونومر","en":"Cement with GIC"}]}]'::jsonb,310)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('ORTHO-REC','ortho','استشارة وسجلات تقويم','Ortho consultation & records',25000,1,30,false,null,0,'[{"session":1,"title":{"ar":"السجلات","en":"Records"},"steps":[{"ar":"صور داخل وخارج الفم","en":"Intra/extra-oral photos"},{"ar":"طبعات دراسية","en":"Study models"},{"ar":"أشعة بانوراما وسيفالومتري","en":"OPG & ceph"},{"ar":"تحليل وشرح الخطة والمدة","en":"Analysis, plan & duration"}]}]'::jsonb,320)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.procedure_templates (code,category,name_ar,name_en,price,sessions,duration_min,per_tooth,result_condition,lab_cost,protocol,sort) values ('ORTHO-FIX','ortho','تقويم ثابت معدني (كامل)','Fixed braces – metal (full)',1500000,20,30,false,null,0,'[{"session":1,"title":{"ar":"تركيب التقويم","en":"Bonding"},"steps":[{"ar":"تنظيف وعزل","en":"Clean & isolate"},{"ar":"حامض وبرايمر","en":"Etch & primer"},{"ar":"لصق البراكتات","en":"Bond brackets"},{"ar":"أول سلك نايتنول","en":"Initial NiTi wire"},{"ar":"تعليمات التنظيف والأكل","en":"Hygiene & diet instructions"}]},{"session":2,"title":{"ar":"مراجعة وتغيير سلك 1","en":"Adjustment visit 1"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":3,"title":{"ar":"مراجعة وتغيير سلك 2","en":"Adjustment visit 2"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":4,"title":{"ar":"مراجعة وتغيير سلك 3","en":"Adjustment visit 3"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":5,"title":{"ar":"مراجعة وتغيير سلك 4","en":"Adjustment visit 4"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":6,"title":{"ar":"مراجعة وتغيير سلك 5","en":"Adjustment visit 5"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":7,"title":{"ar":"مراجعة وتغيير سلك 6","en":"Adjustment visit 6"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":8,"title":{"ar":"مراجعة وتغيير سلك 7","en":"Adjustment visit 7"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":9,"title":{"ar":"مراجعة وتغيير سلك 8","en":"Adjustment visit 8"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":10,"title":{"ar":"مراجعة وتغيير سلك 9","en":"Adjustment visit 9"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":11,"title":{"ar":"مراجعة وتغيير سلك 10","en":"Adjustment visit 10"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":12,"title":{"ar":"مراجعة وتغيير سلك 11","en":"Adjustment visit 11"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":13,"title":{"ar":"مراجعة وتغيير سلك 12","en":"Adjustment visit 12"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":14,"title":{"ar":"مراجعة وتغيير سلك 13","en":"Adjustment visit 13"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":15,"title":{"ar":"مراجعة وتغيير سلك 14","en":"Adjustment visit 14"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":16,"title":{"ar":"مراجعة وتغيير سلك 15","en":"Adjustment visit 15"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":17,"title":{"ar":"مراجعة وتغيير سلك 16","en":"Adjustment visit 16"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":18,"title":{"ar":"مراجعة وتغيير سلك 17","en":"Adjustment visit 17"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":19,"title":{"ar":"مراجعة وتغيير سلك 18","en":"Adjustment visit 18"},"steps":[{"ar":"فحص البراكتات","en":"Check brackets"},{"ar":"تغيير/تفعيل السلك","en":"Change/activate wire"},{"ar":"مطاطات حسب الخطة","en":"Elastics per plan"}]},{"session":20,"title":{"ar":"فك التقويم والمثبت","en":"Debond & retainer"},"steps":[{"ar":"فك البراكتات وتنظيف اللاصق","en":"Remove brackets & adhesive"},{"ar":"تلميع","en":"Polish"},{"ar":"طبعة وتسليم المثبت","en":"Retainer impression & delivery"}]}]'::jsonb,330)
  on conflict (code) do update set category=excluded.category,name_ar=excluded.name_ar,name_en=excluded.name_en,price=excluded.price,sessions=excluded.sessions,duration_min=excluded.duration_min,per_tooth=excluded.per_tooth,result_condition=excluded.result_condition,lab_cost=excluded.lab_cost,protocol=excluded.protocol,sort=excluded.sort;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-FBOND7','Fusion Bond 7','فيوجن بوند 7','Bonding','kit',40500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-MAGMA','Magma NT composite syringe','ماغما NT سرنجة كومبوزت','Restorative','syringe',15000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-MICROGEL','Microgel SF etchant','مايكروجل SF حامض','Bonding','kit',19500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-PFSEAL','PF Seal fissure sealant','بي إف سيل','Preventive','kit',16500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-FLO','Fusion Flo combo','فيوجن فلو','Restorative','kit',27000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-COREFLO','Fusion Core DC Flo','فيوجن كور DC فلو','Restorative','syringe',40500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-CALLC','Cal LC','كال LC','Liners','kit',34500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-FUSIONULTRA','Fusion Ultra D/C resin cement','فيوجن الترا سمنت','Cements','syringe',37500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-MICRON-S','Micron Superior GIC','مايكرون سوبيريور','Cements','kit',22500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-MICRON-L','Micron Luting GIC','مايكرون لوتنك','Cements','kit',22500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ZINCF','Zinc F+ phosphate cement','زنك F+','Cements','kit',11250,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ZITEMP','Zitemp ZOE','زيتمب','Cements','kit',10500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-DOLO','Dolo EDTA gel','دولو جل EDTA','Endo','kit',18000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-EDTA','EDTA solution 17%','محلول EDTA 17%','Endo','bottle',3750,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-CALPLUS','Calplus Ca(OH)₂ + iodoform','كالبلس','Endo','syringe',27000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-CERAFILL','Cerafill RCS bioceramic sealer','سيرافيل RCS','Endo','syringe',25500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ZICAL','Zical root canal sealer','زيكال','Endo','kit',24000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ENDOSEAL','Endoseal','إندوسيل','Endo','kit',15000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-PULPX','Pulp-X devitalizer','بلب إكس','Endo','jar',12000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ALVOCURE','Alvocure iodoform paste','ألفوكيور','Surgery','jar',21750,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-CARVENE','Carvene GP solvent','كارفين','Endo','bottle',7500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-FORMACRESOL','Formacresol','فورموكريزول','Endo','bottle',5250,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-CAMPHENOL','Camphenol','كامفينول','Endo','bottle',5250,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ZNO','Zinc oxide powder 110g','زنك أوكسايد','Endo','jar',4500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-EUGENOL','Eugenol 30ml','أوجينول','Endo','bottle',7500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-SPECTRA','Spectra prophy paste 200g','سبكترا معجون تلميع','Preventive','jar',15000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-REVEAL','Reveal caries indicator','ريفيل كاشف تسوس','Restorative','bottle',10500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-COPAL','Copal-F varnish','كوبال F','Liners','bottle',15000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-FLUOROTOP','Fluorotop APF gel','فلوروتوب','Preventive','bottle',11250,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-GINGIVA','Gingiva Shield VLC','جينجيفا شيلد','Cosmetic','kit',21000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-HEMOSTAL','Hemostal retraction solution','هيموستال','Prostho','bottle',10500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ORAFIL','Orafil-G temporary filling','أورافيل','Restorative','jar',4500,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-ORATEMP','OraTemp C&B','أوراتمب','Prostho','cartridge',48000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-HIFLEX-COMP','Hiflex impression compound','هايفلكس كومباوند','Prostho','box',9750,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-HIFLEX-PASTE','Hiflex impression paste','هايفلكس معجون طبعة','Prostho','kit',27000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-BASEPLATE','Hiflex base plates','هايفلكس بيس بليت','Prostho','box',15000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('PV-CHLORX','Chlor X 2% chlorhexidine 500ml','كلور إكس 500 مل','Endo','bottle',18000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-LIDO','Lidocaine 2% cartridge','بنج ليدوكائين (أمبولة)','Anaesthesia','cartridge',750,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-NEEDLE','Dental needle 27G','إبرة بنج','Anaesthesia','pcs',250,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-GLOVE','Examination gloves (pair)','كفوف فحص (زوج)','Disposables','pair',150,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-MASK','Face mask','كمامة','Disposables','pcs',75,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-BIB','Patient bib','مريلة مريض','Disposables','pcs',100,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-SUCTION','Saliva ejector','شفاط لعاب','Disposables','pcs',75,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-COTTON','Cotton roll','قطن رول','Disposables','pcs',25,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-GAUZE','Sterile gauze','شاش معقم','Disposables','pcs',50,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-SUTURE','Silk suture 3-0','خيط جراحي 3-0','Surgery','pcs',3000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-KFILE','K-files set','مبارد K (طقم)','Endo','set',6000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-ROTARY','Rotary files set','مبارد روتاري (طقم)','Endo','set',22000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-GP','Gutta-percha points (box)','كوتا بيركا (علبة)','Endo','box',6000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-PP','Paper points (box)','بيبر بوينت (علبة)','Endo','box',4000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
insert into public.supply_catalog (sku,name,name_ar,category,unit,unit_cost,currency) values ('CONS-ALGINATE','Alginate 500g','ألجينيت 500 غم','Prostho','bag',9000,'IQD') on conflict (sku) do update set name=excluded.name,name_ar=excluded.name_ar,category=excluded.category,unit=excluded.unit,unit_cost=excluded.unit_cost;
commit;

-- ===================== 03_permissions.sql =====================
-- Generated by scripts/gen-perms.mjs from app/js/perms.js — do not edit by hand.
-- Per-person permissions: role preset + overrides chosen by the clinic owner. Safe to re-run.

alter table public.profiles add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner','doctor','secretary','assistant','accountant','storekeeper'));

create or replace function public.role_perms(r text) returns text[] language sql immutable as $$
  select case r
    when 'owner' then '{appt.view,appt.write,appt.all,appt.delete,patient.view,patient.write,patient.delete,clinical.view,clinical.write,clinical.session,clinical.others,records.view,rx.write,consent.write,billing.view,payment.write,payment.delete,discount.give,expenses.add,expenses.all,cash.close,inventory.view,inventory.write,inventory.consume,inventory.request,inventory.approve,purchasing,labs.view,labs.write,messages.send,reports.own,reports.all,settings.clinic,staff.manage,audit.view}'::text[]
    when 'doctor' then '{appt.view,appt.write,patient.view,patient.write,clinical.view,clinical.write,clinical.session,records.view,rx.write,consent.write,billing.view,inventory.view,inventory.consume,inventory.request,labs.view,labs.write,reports.own}'::text[]
    when 'secretary' then '{appt.view,appt.write,appt.all,appt.delete,patient.view,patient.write,clinical.view,consent.write,billing.view,payment.write,discount.give,expenses.add,cash.close,labs.view,labs.write,messages.send}'::text[]
    when 'assistant' then '{appt.view,patient.view,clinical.view,records.view,inventory.view,inventory.write,inventory.request,inventory.approve,purchasing,labs.view}'::text[]
    when 'accountant' then '{appt.view,patient.view,clinical.view,billing.view,payment.write,discount.give,expenses.add,expenses.all,cash.close,inventory.view,reports.all,messages.send}'::text[]
    when 'storekeeper' then '{inventory.view,inventory.write,inventory.approve,purchasing}'::text[]
    else '{}'::text[] end;
$$;

-- does the signed-in person have this permission?  owner: always.  others: override if set, else their role preset
create or replace function public.perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role = 'owner' then true
                else coalesce((permissions ->> p)::boolean, p = any(public.role_perms(role))) end
    from public.profiles where id = auth.uid() and is_active), false);
$$;
-- any one of several ('*' = any active staff member of the clinic)
create or replace function public.perm_any(ps text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select case when '*' = any(ps) then public.current_clinic() is not null
              else exists (select 1 from unnest(ps) x where public.perm(x)) end;
$$;
grant execute on function public.perm(text), public.perm_any(text[]) to authenticated;

create or replace function public._perm_policies(tbl text, readers text[], writers text[], deleters text[], audited boolean default true)
returns void language plpgsql as $$
begin
  if to_regclass('public.' || tbl) is null then return; end if;
  execute format('alter table public.%I enable row level security', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_read', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_insert', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_update', tbl);
  execute format('drop policy if exists %I on public.%I', tbl || '_delete', tbl);
  execute format('create policy %I on public.%I for select to authenticated using (clinic_id = public.current_clinic() and public.perm_any(%L::text[]))', tbl || '_read', tbl, readers);
  execute format('create policy %I on public.%I for insert to authenticated with check (clinic_id = public.current_clinic() and public.clinic_writable() and public.perm_any(%L::text[]))', tbl || '_insert', tbl, writers);
  execute format('create policy %I on public.%I for update to authenticated using (clinic_id = public.current_clinic() and public.perm_any(%L::text[])) with check (clinic_id = public.current_clinic() and public.clinic_writable())', tbl || '_update', tbl, writers);
  execute format('create policy %I on public.%I for delete to authenticated using (clinic_id = public.current_clinic() and public.clinic_writable() and public.perm_any(%L::text[]))', tbl || '_delete', tbl, deleters);
  execute format('drop trigger if exists %I on public.%I', tbl || '_audit', tbl);
  if audited then
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', tbl || '_audit', tbl);
  end if;
end $$;

select public._perm_policies('chairs', '{*}', '{settings.clinic}', '{settings.clinic}');
select public._perm_policies('procedures', '{*}', '{settings.clinic}', '{settings.clinic}');
select public._perm_policies('patients', '{patient.view}', '{patient.write}', '{patient.delete}');
select public._perm_policies('appointments', '{appt.view}', '{appt.write}', '{appt.delete}');
select public._perm_policies('queue_tickets', '{appt.view,clinical.session}', '{appt.write,clinical.session}', '{appt.delete}');
select public._perm_policies('tooth_conditions', '{clinical.view}', '{clinical.write}', '{clinical.write}');
select public._perm_policies('treatment_plans', '{clinical.view,billing.view}', '{clinical.write}', '{clinical.write}');
select public._perm_policies('treatment_items', '{clinical.view,billing.view}', '{clinical.write,clinical.session}', '{clinical.write}');
select public._perm_policies('visits', '{clinical.view,billing.view}', '{clinical.session}', '{staff.manage}');
select public._perm_policies('payments', '{billing.view}', '{payment.write}', '{payment.delete}');
select public._perm_policies('inventory_items', '{inventory.view,inventory.consume,inventory.request}', '{inventory.write}', '{settings.clinic}');
select public._perm_policies('stock_locations', '{inventory.view,inventory.consume,inventory.request}', '{inventory.write}', '{settings.clinic}');
select public._perm_policies('stock_moves', '{inventory.view,inventory.consume}', '{inventory.write,inventory.consume}', '{settings.clinic}', false);
select public._perm_policies('expenses', '{expenses.all}', '{expenses.add,expenses.all}', '{expenses.all}');
select public._perm_policies('lab_orders', '{labs.view}', '{labs.write}', '{labs.write}');
select public._perm_policies('perio_exams', '{clinical.view,records.view}', '{clinical.write,records.view}', '{clinical.write}');
select public._perm_policies('clinical_notes', '{records.view}', '{clinical.write}', '{clinical.write}');
select public._perm_policies('prescriptions', '{rx.write,patient.view}', '{rx.write}', '{rx.write}');
select public._perm_policies('attachments', '{records.view,patient.view}', '{records.view,patient.write}', '{clinical.write}');
select public._perm_policies('consents', '{patient.view}', '{consent.write}', '{staff.manage}');
select public._perm_policies('message_templates', '{messages.send,settings.clinic}', '{settings.clinic}', '{settings.clinic}');
select public._perm_policies('messages', '{messages.send}', '{messages.send}', '{settings.clinic}');
select public._perm_policies('recurring_expenses', '{expenses.all}', '{expenses.all}', '{expenses.all}');
select public._perm_policies('cash_closes', '{cash.close,expenses.all}', '{cash.close}', '{staff.manage}');
select public._perm_policies('installments', '{billing.view}', '{payment.write}', '{payment.write}');
select public._perm_policies('doctor_payouts', '{expenses.all}', '{expenses.all}', '{staff.manage}');
select public._perm_policies('suppliers', '{purchasing,expenses.all}', '{purchasing}', '{settings.clinic}');
select public._perm_policies('purchase_orders', '{purchasing,expenses.all}', '{purchasing}', '{settings.clinic}');
select public._perm_policies('stock_requests', '{inventory.request,inventory.approve}', '{inventory.request,inventory.approve}', '{settings.clinic}');

-- appointments: change another doctor's appointment only with appt.all
drop policy if exists appointments_update on public.appointments;
create policy appointments_update on public.appointments for update to authenticated
  using (clinic_id = public.current_clinic() and public.perm('appt.write') and (public.perm('appt.all') or doctor_id = auth.uid() or doctor_id is null))
  with check (clinic_id = public.current_clinic() and public.clinic_writable());
-- treatment items: another doctor's case only with clinical.others
drop policy if exists treatment_items_update on public.treatment_items;
create policy treatment_items_update on public.treatment_items for update to authenticated
  using (clinic_id = public.current_clinic() and public.perm_any('{clinical.write,clinical.session}') and (public.perm('clinical.others') or doctor_id = auth.uid() or doctor_id is null))
  with check (clinic_id = public.current_clinic() and public.clinic_writable());
-- stock: full rights move anything; otherwise only consume from your own drawer
drop policy if exists stock_moves_insert on public.stock_moves;
create policy stock_moves_insert on public.stock_moves for insert to authenticated with check (
  clinic_id = public.current_clinic() and public.clinic_writable() and (
    public.perm('inventory.write') or
    (public.perm('inventory.consume') and kind = 'consume' and qty < 0 and
     location_id in (select id from public.stock_locations where doctor_id = auth.uid()))));

-- clinic settings, staff, activity log
drop policy if exists clinics_update on public.clinics;
create policy clinics_update on public.clinics for update to authenticated
  using ((id = public.current_clinic() and public.perm('settings.clinic')) or public.is_platform_admin())
  with check ((id = public.current_clinic() and public.perm('settings.clinic')) or public.is_platform_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((clinic_id = public.current_clinic() and public.perm('staff.manage')) or public.is_platform_admin())
  with check ((clinic_id = public.current_clinic() and public.perm('staff.manage')) or public.is_platform_admin());
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (clinic_id = public.current_clinic() and public.perm('audit.view'));

-- nobody changes their own role, status or permissions; only the owner touches owner accounts or grants the owner role
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare me_role text;
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    if new.clinic_id is distinct from old.clinic_id then raise exception 'clinic cannot be changed'; end if;
    if new.id = auth.uid() and (new.role is distinct from old.role or new.is_active is distinct from old.is_active or new.permissions is distinct from old.permissions) then
      raise exception 'you cannot change your own access';
    end if;
    select role into me_role from public.profiles where id = auth.uid();
    if coalesce(me_role, '') <> 'owner' and (old.role = 'owner' or new.role = 'owner') and new.id <> auth.uid() then
      raise exception 'only the owner can change owner accounts';
    end if;
    -- keep only real permission keys with true/false values
    new.permissions := coalesce((select jsonb_object_agg(k, v) from jsonb_each(coalesce(new.permissions, '{}'::jsonb)) e(k, v)
                                  where jsonb_typeof(v) = 'boolean'), '{}'::jsonb);
  end if;
  return new;
end $$;

-- ===================== 04_queue.sql =====================
-- =====================================================================
-- Paytekht Dental — waiting room: QR check-in, live queue, patient phone alerts
-- Run after 03_permissions.sql (npm run setup does this).
--
-- Staff read/write queue_tickets through RLS (appt.view / appt.write / clinical.session).
-- The patient's phone is anonymous: it only ever talks to the security-definer
-- pub_* functions below, and only sees its own ticket through an unguessable token.
-- =====================================================================

alter table public.clinics add column if not exists checkin_code text unique
  default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
update public.clinics set checkin_code = lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) where checkin_code is null;

create table if not exists public.queue_tickets (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  ticket_no      int  not null,
  token          text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  status         text not null default 'waiting' check (status in ('waiting','called','in_chair','done','left')),
  source         text not null default 'desk' check (source in ('desk','qr')),
  appointment_id uuid references public.appointments(id) on delete set null,
  patient_id     uuid references public.patients(id) on delete set null,
  doctor_id      uuid references public.profiles(id) on delete set null,
  chair_id       uuid references public.chairs(id) on delete set null,
  name           text not null default '' check (length(name) <= 80),
  phone          text not null default '' check (length(phone) <= 30),
  arrived_at     timestamptz not null default now(),
  sort_at        timestamptz not null default now(),
  called_at      timestamptz,
  call_count     int not null default 0,
  seated_at      timestamptz,
  done_at        timestamptz,
  rating         int check (rating between 1 and 5),
  feedback       text not null default '' check (length(feedback) <= 500),
  push           jsonb,                         -- Web Push subscription of the patient's phone
  day            date not null default (now() at time zone 'Asia/Baghdad')::date,
  created_at     timestamptz not null default now(),
  unique (clinic_id, day, ticket_no)
);
create index if not exists queue_tickets_day on public.queue_tickets (clinic_id, day, status);
create index if not exists queue_tickets_appt on public.queue_tickets (appointment_id);
alter table public.queue_tickets replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.queue_tickets;
exception when others then null; end $$;

grant select, insert, update, delete on public.queue_tickets to authenticated;
revoke all on public.queue_tickets from anon;

-- staff access: same rules as js/perms.js TABLES.queue_tickets (not audited: it is high-churn operational data)
select public._perm_policies('queue_tickets', '{appt.view,clinical.session}', '{appt.write,clinical.session}', '{appt.delete}', false);

-- next ticket number of the day, race-safe per clinic
create or replace function public._queue_next_no(p_clinic uuid, p_day date) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext(p_clinic::text || p_day::text));
  select coalesce(max(ticket_no), 0) + 1 into n from queue_tickets where clinic_id = p_clinic and day = p_day;
  return n;
end $$;

create or replace function public._queue_ticket_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ticket_no is null or new.ticket_no = 0 then new.ticket_no := public._queue_next_no(new.clinic_id, new.day); end if;
  return new;
end $$;
drop trigger if exists queue_ticket_defaults on public.queue_tickets;
create trigger queue_ticket_defaults before insert on public.queue_tickets for each row execute function public._queue_ticket_defaults();

-- the appointment status drives the ticket: arrived → in the queue, in_chair → seated, done → finished, no-show/cancel → removed
create or replace function public._queue_sync_appt() returns trigger
language plpgsql security definer set search_path = public as $$
declare t queue_tickets; p patients; today date := (now() at time zone 'Asia/Baghdad')::date;
begin
  if new.status is not distinct from old.status then return new; end if;
  if (new.starts_at at time zone 'Asia/Baghdad')::date <> today then return new; end if;
  select * into t from queue_tickets where appointment_id = new.id and day = today limit 1;
  if t.id is null and new.status in ('arrived','in_chair','done') then
    select * into p from patients where id = new.patient_id;
    insert into queue_tickets (clinic_id, ticket_no, appointment_id, patient_id, doctor_id, chair_id, name, phone, sort_at, day)
      values (new.clinic_id, public._queue_next_no(new.clinic_id, today), new.id, new.patient_id, new.doctor_id, new.chair_id,
              coalesce(left(p.full_name, 80), ''), coalesce(left(p.phone, 30), ''), new.starts_at, today)
      returning * into t;
  end if;
  if t.id is null then return new; end if;
  if new.status = 'in_chair' and t.status not in ('in_chair','done') then update queue_tickets set status = 'in_chair', seated_at = now() where id = t.id; end if;
  if new.status = 'done' and t.status <> 'done' then update queue_tickets set status = 'done', done_at = now() where id = t.id; end if;
  if new.status in ('no_show','cancelled') then update queue_tickets set status = 'left' where id = t.id; end if;
  return new;
end $$;
drop trigger if exists appointments_queue_sync on public.appointments;
create trigger appointments_queue_sync after update of status on public.appointments for each row execute function public._queue_sync_appt();

-- ---------------------------------------------------------------------
-- public API for the patient's phone (anon). Never returns other patients' data.
-- ---------------------------------------------------------------------
create or replace function public._digits(s text) returns text language sql immutable as $$
  select right(regexp_replace(translate(coalesce(s, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '\D', '', 'g'), 10) $$;

create or replace function public.pub_clinic(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', name, 'open', status = 'active' and paid_until > now()) from clinics where checkin_code = p_code $$;

-- today's appointments for this phone number: first name, time and doctor only
create or replace function public.pub_lookup(p_code text, p_phone text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('appointment_id', a.id, 'first_name', split_part(p.full_name, ' ', 1),
           'starts_at', a.starts_at, 'doctor', coalesce(d.full_name, '')) order by a.starts_at), '[]'::jsonb)
  from clinics c
  join appointments a on a.clinic_id = c.id
  join patients p on p.id = a.patient_id
  left join profiles d on d.id = a.doctor_id
  where c.checkin_code = p_code and length(public._digits(p_phone)) >= 9
    and public._digits(p.phone) = public._digits(p_phone)
    and (a.starts_at at time zone 'Asia/Baghdad')::date = (now() at time zone 'Asia/Baghdad')::date
    and a.status in ('scheduled','confirmed','arrived') $$;

create or replace function public.pub_checkin(p_code text, p_phone text, p_name text, p_appointment uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clinics; a appointments; p patients; t queue_tickets; today date := (now() at time zone 'Asia/Baghdad')::date;
begin
  select * into c from clinics where checkin_code = p_code;
  if c.id is null or not (c.status = 'active' and c.paid_until > now()) then raise exception 'clinic_not_found'; end if;
  if length(public._digits(p_phone)) < 9 then raise exception 'phone_required'; end if;
  -- simple flood guard: at most 300 QR tickets per clinic per day
  if (select count(*) from queue_tickets where clinic_id = c.id and day = today and source = 'qr') >= 300 then raise exception 'rate_limited'; end if;
  if p_appointment is not null then
    select * into a from appointments where id = p_appointment and clinic_id = c.id;
    select * into p from patients where id = a.patient_id;
    if a.id is null or (a.starts_at at time zone 'Asia/Baghdad')::date <> today or public._digits(p.phone) <> public._digits(p_phone) then raise exception 'not_found'; end if;
    select * into t from queue_tickets where appointment_id = a.id and day = today limit 1;
    if t.id is null then
      if a.status in ('scheduled','confirmed') then update appointments set status = 'arrived' where id = a.id; end if;   -- trigger creates the ticket
      update queue_tickets set source = 'qr' where appointment_id = a.id and day = today returning * into t;
      if t.id is null then
        insert into queue_tickets (clinic_id, ticket_no, appointment_id, patient_id, doctor_id, chair_id, name, phone, sort_at, source, day)
          values (c.id, public._queue_next_no(c.id, today), a.id, a.patient_id, a.doctor_id, a.chair_id, left(p.full_name, 80), left(p.phone, 30), a.starts_at, 'qr', today) returning * into t;
      end if;
    end if;
  else
    if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'name_required'; end if;
    select * into t from queue_tickets where clinic_id = c.id and day = today and appointment_id is null
      and public._digits(phone) = public._digits(p_phone) and status in ('waiting','called') limit 1;
    if t.id is null then
      select * into p from patients where clinic_id = c.id and public._digits(phone) = public._digits(p_phone) limit 1;
      insert into queue_tickets (clinic_id, ticket_no, patient_id, name, phone, source, day)
        values (c.id, public._queue_next_no(c.id, today), p.id, left(trim(p_name), 80), left(p_phone, 30), 'qr', today) returning * into t;
    end if;
  end if;
  return jsonb_build_object('token', t.token);
end $$;

-- the patient's live view: position, estimate, doctor & chair names (mirrors app/js/queue.js view())
create or replace function public.pub_ticket(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t queue_tickets; c clinics; ahead int := 0; eta int := 0; seated record; ndocs int;
begin
  if length(coalesce(p_token, '')) < 16 then return null; end if;
  select * into t from queue_tickets where token = p_token;
  if t.id is null then return null; end if;
  select * into c from clinics where id = t.clinic_id;
  if t.status = 'waiting' then
    select count(*), coalesce(sum(coalesce(a.duration_min, 20)), 0) into ahead, eta
      from queue_tickets q left join appointments a on a.id = q.appointment_id
      where q.clinic_id = t.clinic_id and q.day = t.day and q.status = 'waiting' and q.id <> t.id
        and (t.doctor_id is null or q.doctor_id = t.doctor_id)
        and (q.sort_at < t.sort_at or (q.sort_at = t.sort_at and q.ticket_no < t.ticket_no));
    select q.seated_at, coalesce(a.duration_min, 20) as dur into seated
      from queue_tickets q left join appointments a on a.id = q.appointment_id
      where q.clinic_id = t.clinic_id and q.day = t.day and q.status = 'in_chair' and (t.doctor_id is null or q.doctor_id = t.doctor_id)
      order by q.seated_at limit 1;
    if seated.dur is not null then eta := eta + greatest(5, seated.dur - (extract(epoch from now() - coalesce(seated.seated_at, now())) / 60)::int); end if;
    if t.doctor_id is null then
      select greatest(1, count(*)) into ndocs from profiles where clinic_id = t.clinic_id and is_active and (role = 'doctor' or is_doctor);
      eta := eta / ndocs;
    end if;
    eta := ceil(eta / 5.0) * 5;
  end if;
  return jsonb_build_object('id', t.id, 'ticket_no', t.ticket_no, 'status', t.status, 'ahead', ahead, 'eta_min', eta,
    'called_at', t.called_at, 'call_count', t.call_count, 'seated_at', t.seated_at, 'created_at', t.created_at, 'rating', t.rating,
    'clinic', c.name, 'first_name', split_part(t.name, ' ', 1),
    'doctor', coalesce((select full_name from profiles where id = t.doctor_id), ''),
    'chair', coalesce((select name from chairs where id = t.chair_id), ''));
end $$;

create or replace function public.pub_ticket_push(p_token text, p_sub jsonb) returns boolean
language sql security definer set search_path = public as $$
  update queue_tickets set push = p_sub where token = p_token and length(p_token) >= 16 and day >= (now() at time zone 'Asia/Baghdad')::date - 1
    and p_sub ? 'endpoint' and (p_sub->>'endpoint') like 'https://%' returning true $$;

create or replace function public.pub_ticket_rate(p_token text, p_stars int, p_note text) returns boolean
language sql security definer set search_path = public as $$
  update queue_tickets set rating = greatest(1, least(5, p_stars)), feedback = left(coalesce(p_note, ''), 500)
  where token = p_token and length(p_token) >= 16 and status = 'done' returning true $$;

create or replace function public.pub_ticket_leave(p_token text) returns boolean
language sql security definer set search_path = public as $$
  update queue_tickets set status = 'left' where token = p_token and length(p_token) >= 16 and status in ('waiting','called') returning true $$;

revoke all on function public.pub_clinic(text), public.pub_lookup(text, text), public.pub_checkin(text, text, text, uuid),
  public.pub_ticket(text), public.pub_ticket_push(text, jsonb), public.pub_ticket_rate(text, int, text), public.pub_ticket_leave(text) from public;
grant execute on function public.pub_clinic(text), public.pub_lookup(text, text), public.pub_checkin(text, text, text, uuid),
  public.pub_ticket(text), public.pub_ticket_push(text, jsonb), public.pub_ticket_rate(text, int, text), public.pub_ticket_leave(text) to anon, authenticated;
revoke all on function public._queue_next_no(uuid, date), public._queue_sync_appt(), public._queue_ticket_defaults() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- message log (after-care / reminders sent on WhatsApp from the app)
-- ---------------------------------------------------------------------
create table if not exists public.messages (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id     uuid references public.patients(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete set null,
  kind           text not null default 'manual' check (length(kind) <= 30),
  channel        text not null default 'whatsapp' check (channel in ('whatsapp','sms','manual')),
  body           text not null default '' check (length(body) <= 4000),
  status         text not null default 'queued' check (status in ('queued','sent','failed')),
  error          text not null default '',
  sent_by        uuid default auth.uid(),
  sent_at        timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists messages_patient on public.messages (patient_id, created_at desc);
grant select, insert, update, delete on public.messages to authenticated;
select public._perm_policies('messages', '{messages.send}', '{messages.send}', '{settings.clinic}', false);
