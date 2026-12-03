-- =====================================================================
-- Paytekht Dental — Implant Passport
-- Every placed implant is recorded with brand, system, size and LOT number.
-- The patient keeps a card/link; anyone holding it can verify the implant (no other patient data).
-- Run after 05_platform.sql.
-- =====================================================================
create table if not exists public.implant_records (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null default public.current_clinic() references public.clinics(id) on delete cascade,
  patient_id  uuid not null references public.patients(id) on delete cascade,
  item_id     uuid references public.treatment_items(id) on delete set null,
  tooth       int,
  brand       text not null default '' check (length(brand) <= 60),
  system      text not null default '' check (length(system) <= 60),
  diameter    numeric(4,2),
  length      numeric(4,1),
  lot         text not null default '' check (length(lot) <= 60),
  ref         text not null default '' check (length(ref) <= 60),
  torque      int,
  notes       text not null default '' check (length(notes) <= 1000),
  placed_at   date not null default (now() at time zone 'Asia/Baghdad')::date,
  doctor_id   uuid default auth.uid() references public.profiles(id) on delete set null,
  token       text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  created_at  timestamptz not null default now()
);
create index if not exists implant_records_patient on public.implant_records (patient_id);
create index if not exists implant_records_lot on public.implant_records (clinic_id, lot);
grant select, insert, update, delete on public.implant_records to authenticated;
revoke all on public.implant_records from anon;
select public._perm_policies('implant_records', '{clinical.view,billing.view}', '{clinical.write,clinical.session}', '{clinical.write}');

-- public verification for the patient's card: implant facts + clinic + first name only
create or replace function public.pub_implant(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('brand', r.brand, 'system', r.system, 'diameter', r.diameter, 'length', r.length, 'lot', r.lot,
    'tooth', r.tooth, 'placed_at', r.placed_at, 'clinic', c.name, 'doctor', coalesce(d.full_name, ''), 'patient', split_part(p.full_name, ' ', 1))
  from implant_records r join clinics c on c.id = r.clinic_id join patients p on p.id = r.patient_id left join profiles d on d.id = r.doctor_id
  where r.token = p_token and length(coalesce(p_token, '')) >= 16 $$;
revoke all on function public.pub_implant(text) from public;
grant execute on function public.pub_implant(text) to anon, authenticated;
