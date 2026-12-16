-- Spazio Beauty & Nails · 1/4 Esquema de datos
-- Toda tabla lleva salon_id para atender varios salones sin mezclar datos.
-- La base de datos es la última línea de defensa: tipos, restricciones y exclusión.

create extension if not exists btree_gist;

create type app_role as enum ('admin', 'reception', 'professional', 'client');
create type appt_status as enum ('pending', 'confirmed', 'in_service', 'completed', 'cancelled', 'no_show');

create table salons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (length(name) between 2 and 120),
  timezone text not null default 'America/Bogota',
  cancel_hours int not null default 4 check (cancel_hours between 0 and 168),
  max_active_appointments int not null default 5 check (max_active_appointments between 1 and 50),
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  salon_id uuid not null references salons (id),
  role app_role not null default 'client',
  full_name text not null check (length(full_name) between 2 and 120),
  phone text check (phone ~ '^\+?[0-9]{7,15}$'),
  whatsapp_opt_in boolean not null default false,
  whatsapp_opt_in_at timestamptz,
  privacy_accepted_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table specialties (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons (id),
  slug text not null check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (length(name) between 2 and 80), -- Cabello, Uñas, Belleza y bienestar
  sort_order smallint not null default 0,
  unique (salon_id, slug)
);

create table professional_specialties (
  professional_id uuid references profiles (id) on delete cascade,
  specialty_id uuid references specialties (id) on delete cascade,
  primary key (professional_id, specialty_id)
);

create table services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons (id),
  specialty_id uuid not null references specialties (id),
  name text not null check (length(name) between 2 and 120),
  description text check (length(description) <= 400),
  duration_min int not null check (duration_min between 5 and 480),
  price_cop int not null check (price_cop >= 0), -- 0 = "valor en el salón"
  sort_order smallint not null default 0,
  active boolean not null default true
);

create table professional_services (
  professional_id uuid references profiles (id) on delete cascade,
  service_id uuid references services (id) on delete cascade,
  primary key (professional_id, service_id)
);

create table salon_hours (
  salon_id uuid references salons (id) on delete cascade,
  weekday smallint check (weekday between 0 and 6), -- 0 = domingo
  opens time not null,
  closes time not null check (closes > opens),
  primary key (salon_id, weekday)
);

create table professional_schedules ( -- horario individual
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts time not null,
  ends time not null check (ends > starts)
);

create table time_off ( -- bloqueos, festivos, vacaciones
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons (id),
  professional_id uuid references profiles (id) on delete cascade, -- null = todo el salón
  during tstzrange not null,
  reason text check (length(reason) <= 200)
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons (id),
  client_id uuid not null references profiles (id),
  professional_id uuid not null references profiles (id),
  service_id uuid not null references services (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status appt_status not null default 'confirmed',
  price_cop int not null check (price_cop >= 0), -- precio al momento de reservar
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Pieza central: dos citas activas del mismo profesional no pueden solaparse,
  -- aunque dos clientes reserven en el mismo milisegundo.
  constraint appointments_no_overlap exclude using gist (
    professional_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status in ('pending', 'confirmed', 'in_service'))
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid references appointments (id) on delete cascade,
  template text not null,
  status text not null default 'queued',
  provider_message_id text,
  error text,
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigint generated always as identity primary key,
  salon_id uuid,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  diff jsonb,
  at timestamptz not null default now()
);

create index appointments_professional_starts_idx on appointments (professional_id, starts_at);
create index appointments_client_starts_idx on appointments (client_id, starts_at);
create index appointments_salon_starts_idx on appointments (salon_id, starts_at);
create index profiles_salon_idx on profiles (salon_id);
create index services_salon_idx on services (salon_id);
create index professional_schedules_pro_idx on professional_schedules (professional_id, weekday);
create index time_off_salon_idx on time_off using gist (salon_id, during);
create index audit_log_salon_at_idx on audit_log (salon_id, at desc);
