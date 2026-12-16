-- Spazio Beauty & Nails · 6 Reservas sin cuenta y panel de administración
--
-- Cambios de diseño:
-- * El cliente agenda sin crear cuenta: deja nombre, teléfono y dirección (tabla customers).
-- * Los profesionales son registros del salón que el administrador gestiona desde el panel;
--   no necesitan cuenta. Solo el personal que entra al panel (admin, recepción) tiene usuario.
-- * Las reservas web entran como 'pending' hasta que el salón las confirma.
--
-- Las tablas que se rehacen aquí estaban vacías cuando se aplicó esta migración.

-- ---------- Limpieza del modelo anterior (citas ligadas a cuentas) ----------
drop function if exists get_availability(uuid, uuid, date);
drop function if exists book_appointment(uuid, uuid, timestamptz, uuid);
drop function if exists list_professionals(uuid);
drop function if exists my_appointments();
drop function if exists cancel_appointment(uuid);
drop function if exists set_appointment_status(uuid, appt_status);
drop function if exists staff_agenda(timestamptz, timestamptz);
drop function if exists configurar_profesional(text, text[]);

drop table if exists notifications;
drop table if exists appointments;
drop table if exists time_off;
drop table if exists professional_schedules;
drop table if exists professional_services;
drop table if exists professional_specialties;

-- ---------- Ajustes del salón ----------
alter table salons
  add column if not exists min_notice_min int not null default 60 check (min_notice_min between 0 and 1440);
update salons set max_active_appointments = 3; -- citas activas por teléfono

-- ---------- Nuevas tablas ----------
create table professionals (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons (id),
  full_name text not null check (length(full_name) between 2 and 80),
  active boolean not null default true,
  profile_id uuid unique references profiles (id) on delete set null, -- si además entra al panel
  sort_order smallint not null default 0,
  created_at timestamptz not null default now()
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons (id),
  full_name text not null check (length(full_name) between 2 and 120),
  phone text not null check (phone ~ '^\+?[0-9]{7,15}$'),
  address text check (length(address) <= 200),
  privacy_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (salon_id, phone)
);

create table professional_services (
  professional_id uuid references professionals (id) on delete cascade,
  service_id uuid references services (id) on delete cascade,
  primary key (professional_id, service_id)
);

create table professional_schedules (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  starts time not null,
  ends time not null check (ends > starts),
  unique (professional_id, weekday)
);

create table time_off ( -- cierres, festivos, vacaciones y bloqueos
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons (id),
  professional_id uuid references professionals (id) on delete cascade, -- null = todo el salón
  during tstzrange not null check (not isempty(during)),
  reason text check (length(reason) <= 200),
  created_at timestamptz not null default now()
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  salon_id uuid not null references salons (id),
  customer_id uuid not null references customers (id),
  professional_id uuid not null references professionals (id),
  service_id uuid not null references services (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status appt_status not null default 'pending',
  price_cop int not null check (price_cop >= 0), -- precio al momento de reservar
  notes text check (length(notes) <= 300),
  source text not null default 'web' check (source in ('web', 'salon')),
  client_ip_hash text, -- hash de la IP para limitar abusos; nunca la IP en claro
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Dos citas activas del mismo profesional nunca se cruzan, aunque lleguen al mismo tiempo.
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

create index appointments_professional_starts_idx on appointments (professional_id, starts_at);
create index appointments_customer_starts_idx on appointments (customer_id, starts_at);
create index appointments_salon_starts_idx on appointments (salon_id, starts_at);
create index appointments_ip_idx on appointments (client_ip_hash, created_at);
create index professionals_salon_idx on professionals (salon_id);
create index time_off_salon_idx on time_off using gist (salon_id, during);

-- ---------- Permisos base ----------
alter table professionals enable row level security;
alter table customers enable row level security;
alter table professional_services enable row level security;
alter table professional_schedules enable row level security;
alter table time_off enable row level security;
alter table appointments enable row level security;
alter table notifications enable row level security;

revoke all on professionals, customers, professional_services, professional_schedules, time_off, appointments, notifications from anon;
revoke truncate, references, trigger on professionals, customers, professional_services, professional_schedules, time_off, appointments, notifications from authenticated;
revoke all on notifications from authenticated;
revoke insert, update, delete on appointments from authenticated; -- citas: solo por funciones

-- ---------- Ayudantes ----------
create function es_personal() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth_role() in ('admin', 'reception', 'professional'), false)
$$;

create function mi_profesional() returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from professionals p join profiles pf on pf.id = p.profile_id
  where pf.id = auth.uid() and pf.active and p.active
$$;

revoke all on function es_personal() from public, anon;
revoke all on function mi_profesional() from public, anon;
grant execute on function es_personal() to authenticated;
grant execute on function mi_profesional() to authenticated;

-- ---------- Políticas ----------
create policy professionals_read on professionals for select to authenticated
  using (salon_id = auth_salon() and es_personal());
create policy professionals_admin on professionals for all to authenticated
  using (salon_id = auth_salon() and auth_role() = 'admin')
  with check (salon_id = auth_salon() and auth_role() = 'admin');

create policy customers_read on customers for select to authenticated
  using (salon_id = auth_salon() and auth_role() in ('admin', 'reception'));
create policy customers_edit on customers for update to authenticated
  using (salon_id = auth_salon() and auth_role() in ('admin', 'reception'))
  with check (salon_id = auth_salon() and auth_role() in ('admin', 'reception'));
revoke insert, delete on customers from authenticated; -- se crean al reservar

create policy pro_services_read on professional_services for select to authenticated using (
  es_personal() and exists (select 1 from professionals p where p.id = professional_id and p.salon_id = auth_salon())
);
create policy pro_services_admin on professional_services for all to authenticated
  using (auth_role() = 'admin' and exists (select 1 from professionals p where p.id = professional_id and p.salon_id = auth_salon()))
  with check (auth_role() = 'admin' and exists (select 1 from professionals p where p.id = professional_id and p.salon_id = auth_salon()));

create policy pro_schedules_read on professional_schedules for select to authenticated using (
  es_personal() and exists (select 1 from professionals p where p.id = professional_id and p.salon_id = auth_salon())
);
create policy pro_schedules_admin on professional_schedules for all to authenticated
  using (auth_role() = 'admin' and exists (select 1 from professionals p where p.id = professional_id and p.salon_id = auth_salon()))
  with check (auth_role() = 'admin' and exists (select 1 from professionals p where p.id = professional_id and p.salon_id = auth_salon()));

create policy time_off_read on time_off for select to authenticated
  using (salon_id = auth_salon() and es_personal());
create policy time_off_staff on time_off for all to authenticated
  using (salon_id = auth_salon() and auth_role() in ('admin', 'reception'))
  with check (salon_id = auth_salon() and auth_role() in ('admin', 'reception'));

create policy appt_read on appointments for select to authenticated using (
  salon_id = auth_salon()
  and (auth_role() in ('admin', 'reception') or professional_id = mi_profesional())
);

create trigger audit_professionals after insert or update or delete on professionals
  for each row execute function audit_row();
create trigger audit_time_off after insert or update or delete on time_off
  for each row execute function audit_row();

-- ---------- Teléfono normalizado (celular colombiano → +57) ----------
create function normalizar_telefono(p text) returns text
language plpgsql immutable set search_path = public as $$
declare
  v text := regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g');
  d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if left(v, 1) <> '+' and d ~ '^3[0-9]{9}$' then return '+57' || d; end if;
  if d ~ '^573[0-9]{9}$' then return '+' || d; end if;
  if length(d) between 7 and 15 then return case when left(v, 1) = '+' then '+' || d else d end; end if;
  return null;
end $$;
revoke all on function normalizar_telefono(text) from public, anon, authenticated;

-- ---------- Motor de horarios libres ----------
-- Horario del salón ∩ horario del profesional, menos cierres y citas activas, en espacios de 15 minutos.
create function slots_disponibles(p_salon uuid, p_service uuid, p_date date, p_professional uuid, p_aviso interval)
returns table (professional_id uuid, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  with cfg as (select s.timezone as tz from salons s where s.id = p_salon),
  svc as (select make_interval(mins => sv.duration_min) as dur from services sv
          where sv.id = p_service and sv.salon_id = p_salon and sv.active),
  pros as (
    select p.id from professionals p
    join professional_services ps on ps.professional_id = p.id and ps.service_id = p_service
    where p.salon_id = p_salon and p.active and (p_professional is null or p.id = p_professional)
  ),
  ventanas as (
    select pr.id as pid, greatest(h.opens, sc.starts) as desde, least(h.closes, sc.ends) as hasta
    from pros pr
    join professional_schedules sc on sc.professional_id = pr.id and sc.weekday = extract(dow from p_date)
    join salon_hours h on h.salon_id = p_salon and h.weekday = extract(dow from p_date)
    where greatest(h.opens, sc.starts) < least(h.closes, sc.ends)
  ),
  espacios as (
    select v.pid, (g at time zone cfg.tz) as inicio, svc.dur
    from ventanas v, cfg, svc,
         generate_series(p_date + v.desde, p_date + v.hasta - svc.dur, interval '15 minutes') g
  )
  select e.pid, e.inicio from espacios e
  where e.inicio >= now() + p_aviso
    and e.inicio <= now() + interval '90 days'
    and not exists (
      select 1 from time_off t
      where t.salon_id = p_salon and (t.professional_id is null or t.professional_id = e.pid)
        and t.during && tstzrange(e.inicio, e.inicio + e.dur))
    and not exists (
      select 1 from appointments a
      where a.professional_id = e.pid and a.status in ('pending', 'confirmed', 'in_service')
        and tstzrange(a.starts_at, a.ends_at) && tstzrange(e.inicio, e.inicio + e.dur))
$$;
revoke all on function slots_disponibles(uuid, uuid, date, uuid, interval) from public, anon, authenticated;

-- Crea la cita con el profesional libre que tenga menos citas ese día. Uso interno.
create function crear_cita(
  p_salon uuid, p_service uuid, p_start timestamptz, p_professional uuid, p_customer uuid,
  p_status appt_status, p_source text, p_notes text, p_actor uuid, p_aviso interval)
returns appointments
language plpgsql security definer set search_path = public as $$
declare
  v_svc services;
  v_tz text;
  v_dia date;
  v_pro uuid;
  v_appt appointments;
begin
  select * into v_svc from services where id = p_service and salon_id = p_salon and active;
  if not found then raise exception 'servicio_invalido'; end if;
  select timezone into v_tz from salons where id = p_salon;
  v_dia := (p_start at time zone v_tz)::date;

  for v_pro in
    select s.professional_id
    from slots_disponibles(p_salon, p_service, v_dia, p_professional, p_aviso) s
    left join appointments a on a.professional_id = s.professional_id
      and a.status in ('pending', 'confirmed', 'in_service')
      and (a.starts_at at time zone v_tz)::date = v_dia
    where s.inicio = p_start
    group by s.professional_id
    order by count(a.id), random()
  loop
    begin
      insert into appointments (salon_id, customer_id, professional_id, service_id, starts_at, ends_at,
                                status, price_cop, notes, source, created_by)
      values (p_salon, p_customer, v_pro, p_service, p_start, p_start + make_interval(mins => v_svc.duration_min),
              p_status, v_svc.price_cop, p_notes, p_source, p_actor)
      returning * into v_appt;
      return v_appt;
    exception when exclusion_violation then
      null; -- otra reserva tomó este espacio en el mismo instante: se prueba con el siguiente profesional
    end;
  end loop;
  raise exception 'horario_ocupado';
end $$;
revoke all on function crear_cita(uuid, uuid, timestamptz, uuid, uuid, appt_status, text, text, uuid, interval) from public, anon, authenticated;

-- ---------- API pública (visitantes sin cuenta) ----------
create function public_salon_info(p_salon_slug text default 'spazio')
returns table (weekday smallint, opens time, closes time)
language sql stable security definer set search_path = public as $$
  select h.weekday, h.opens, h.closes from salon_hours h join salons s on s.id = h.salon_id
  where s.slug = p_salon_slug order by h.weekday
$$;
revoke all on function public_salon_info(text) from public;
grant execute on function public_salon_info(text) to anon, authenticated;

create function public_availability(
  p_service uuid, p_date date, p_professional uuid default null, p_salon_slug text default 'spazio')
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  v_salon salons;
begin
  select * into v_salon from salons where slug = p_salon_slug;
  if not found then raise exception 'salon_invalido'; end if;
  return query
    select distinct s.inicio
    from slots_disponibles(v_salon.id, p_service, p_date, p_professional, make_interval(mins => v_salon.min_notice_min)) s
    order by 1;
end $$;
revoke all on function public_availability(uuid, date, uuid, text) from public;
grant execute on function public_availability(uuid, date, uuid, text) to anon, authenticated;

create function public_book(
  p_service uuid, p_start timestamptz, p_name text, p_phone text, p_address text,
  p_notes text default null, p_privacy boolean default false, p_salon_slug text default 'spazio')
returns table (code text, starts_at timestamptz, ends_at timestamptz, service_name text, professional_name text, status appt_status)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_salon salons;
  v_name text;
  v_phone text;
  v_addr text;
  v_notes text;
  v_ip text;
  v_cust uuid;
  v_appt appointments;
begin
  if not coalesce(p_privacy, false) then raise exception 'privacidad_requerida'; end if;
  select * into v_salon from salons where slug = p_salon_slug;
  if not found then raise exception 'salon_invalido'; end if;

  v_name := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  if v_name is null or length(v_name) not between 2 and 120 then raise exception 'nombre_invalido'; end if;
  v_phone := normalizar_telefono(p_phone);
  if v_phone is null then raise exception 'telefono_invalido'; end if;
  v_addr := nullif(regexp_replace(trim(coalesce(p_address, '')), '\s+', ' ', 'g'), '');
  if v_addr is null or length(v_addr) not between 5 and 200 then raise exception 'direccion_invalida'; end if;
  v_notes := nullif(left(trim(coalesce(p_notes, '')), 300), '');

  -- Límite por conexión: se guarda solo un hash de la IP.
  v_ip := nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  if v_ip is not null and (
    select count(*) from appointments ap
    where ap.client_ip_hash = md5(v_ip) and ap.created_at > now() - interval '1 hour') >= 6 then
    raise exception 'demasiados_intentos';
  end if;

  -- Límite por teléfono: citas activas futuras.
  if (select count(*) from appointments ap join customers c on c.id = ap.customer_id
      where c.salon_id = v_salon.id and c.phone = v_phone
        and ap.status in ('pending', 'confirmed') and ap.starts_at > now()) >= v_salon.max_active_appointments then
    raise exception 'limite_citas';
  end if;

  insert into customers (salon_id, full_name, phone, address, privacy_accepted_at)
  values (v_salon.id, v_name, v_phone, v_addr, now())
  on conflict (salon_id, phone) do update
    set full_name = excluded.full_name, address = excluded.address, privacy_accepted_at = now()
  returning id into v_cust;

  v_appt := crear_cita(v_salon.id, p_service, p_start, null, v_cust, 'pending', 'web', v_notes, null,
                       make_interval(mins => v_salon.min_notice_min));
  if v_ip is not null then
    update appointments set client_ip_hash = md5(v_ip) where id = v_appt.id;
  end if;

  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_salon.id, null, 'book_web', 'appointments', v_appt.id,
          jsonb_build_object('service', p_service, 'starts_at', p_start));

  return query
    select v_appt.code, v_appt.starts_at, v_appt.ends_at, s.name, p.full_name, v_appt.status
    from services s, professionals p
    where s.id = v_appt.service_id and p.id = v_appt.professional_id;
end $$;
revoke all on function public_book(uuid, timestamptz, text, text, text, text, boolean, text) from public;
grant execute on function public_book(uuid, timestamptz, text, text, text, text, boolean, text) to anon, authenticated;

-- ---------- API del panel (personal con cuenta) ----------
create function staff_agenda(p_from timestamptz, p_to timestamptz)
returns table (
  id uuid, code text, starts_at timestamptz, ends_at timestamptz, status appt_status, price_cop int,
  service_id uuid, service_name text, professional_id uuid, professional_name text,
  customer_id uuid, customer_name text, customer_phone text, customer_address text,
  notes text, source text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_role app_role := auth_role();
  v_salon uuid := auth_salon();
  v_pro uuid := mi_profesional();
begin
  if v_role is null or v_role = 'client' then raise exception 'no_autorizado' using errcode = '42501'; end if;
  if p_to <= p_from or p_to - p_from > interval '93 days' then raise exception 'rango_invalido'; end if;
  return query
  select a.id, a.code, a.starts_at, a.ends_at, a.status,
         case when v_role = 'professional' then null else a.price_cop end,
         a.service_id, s.name, a.professional_id, p.full_name,
         a.customer_id, c.full_name, c.phone, c.address, a.notes, a.source, a.created_at
  from appointments a
  join services s on s.id = a.service_id
  join professionals p on p.id = a.professional_id
  join customers c on c.id = a.customer_id
  where a.salon_id = v_salon and a.starts_at >= p_from and a.starts_at < p_to
    and (v_role in ('admin', 'reception') or a.professional_id = v_pro)
  order by a.starts_at, p.full_name;
end $$;
revoke all on function staff_agenda(timestamptz, timestamptz) from public, anon;
grant execute on function staff_agenda(timestamptz, timestamptz) to authenticated;

create function set_appointment_status(p_id uuid, p_status appt_status)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role app_role := auth_role();
  v_appt appointments;
begin
  if v_role is null or v_role = 'client' then raise exception 'no_autorizado' using errcode = '42501'; end if;
  select * into v_appt from appointments where id = p_id and salon_id = auth_salon() for update;
  if not found then raise exception 'cita_invalida'; end if;
  if v_role = 'professional' and v_appt.professional_id is distinct from mi_profesional() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if v_appt.status in ('cancelled', 'completed', 'no_show') and v_role <> 'admin' then
    raise exception 'estado_invalido';
  end if;
  update appointments set status = p_status where id = p_id;
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_appt.salon_id, auth.uid(), 'status', 'appointments', p_id,
          jsonb_build_object('antes', v_appt.status, 'despues', p_status));
exception when exclusion_violation then
  raise exception 'horario_ocupado';
end $$;
revoke all on function set_appointment_status(uuid, appt_status) from public, anon;
grant execute on function set_appointment_status(uuid, appt_status) to authenticated;

-- Cita creada por el salón (llamada, visita): queda confirmada.
create function staff_create_appointment(
  p_service uuid, p_start timestamptz, p_professional uuid, p_name text, p_phone text,
  p_address text default null, p_notes text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_salon uuid := auth_salon();
  v_name text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  v_phone text := normalizar_telefono(p_phone);
  v_addr text := nullif(left(trim(coalesce(p_address, '')), 200), '');
  v_cust uuid;
  v_appt appointments;
begin
  if auth_role() not in ('admin', 'reception') or auth_role() is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if v_name is null or length(v_name) not between 2 and 120 then raise exception 'nombre_invalido'; end if;
  if v_phone is null then raise exception 'telefono_invalido'; end if;

  insert into customers (salon_id, full_name, phone, address)
  values (v_salon, v_name, v_phone, v_addr)
  on conflict (salon_id, phone) do update
    set full_name = excluded.full_name, address = coalesce(excluded.address, customers.address)
  returning id into v_cust;

  v_appt := crear_cita(v_salon, p_service, p_start, p_professional, v_cust, 'confirmed', 'salon',
                       nullif(left(trim(coalesce(p_notes, '')), 300), ''), auth.uid(), interval '-12 hours');
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_salon, auth.uid(), 'book_salon', 'appointments', v_appt.id, jsonb_build_object('starts_at', p_start));
  return v_appt.id;
end $$;
revoke all on function staff_create_appointment(uuid, timestamptz, uuid, text, text, text, text) from public, anon;
grant execute on function staff_create_appointment(uuid, timestamptz, uuid, text, text, text, text) to authenticated;

-- Horarios libres para el panel (sin la anticipación mínima de la web).
create function staff_availability(p_service uuid, p_date date, p_professional uuid default null)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
begin
  if auth_role() not in ('admin', 'reception') or auth_role() is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return query
    select distinct s.inicio
    from slots_disponibles(auth_salon(), p_service, p_date, p_professional, interval '-12 hours') s
    order by 1;
end $$;
revoke all on function staff_availability(uuid, date, uuid) from public, anon;
grant execute on function staff_availability(uuid, date, uuid) to authenticated;

-- Reprogramar: libera el espacio actual y busca el nuevo dentro de la misma transacción.
create function staff_reschedule(p_id uuid, p_start timestamptz, p_professional uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_appt appointments;
  v_svc services;
  v_tz text;
  v_pro uuid;
begin
  if auth_role() not in ('admin', 'reception') or auth_role() is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  select * into v_appt from appointments where id = p_id and salon_id = auth_salon() for update;
  if not found then raise exception 'cita_invalida'; end if;
  if v_appt.status not in ('pending', 'confirmed') then raise exception 'estado_invalido'; end if;
  select * into v_svc from services where id = v_appt.service_id;
  select timezone into v_tz from salons where id = v_appt.salon_id;

  update appointments set status = 'cancelled' where id = p_id; -- libera su propio espacio
  select s.professional_id into v_pro
  from slots_disponibles(v_appt.salon_id, v_appt.service_id, (p_start at time zone v_tz)::date,
                         p_professional, interval '-12 hours') s
  where s.inicio = p_start
  order by (s.professional_id = v_appt.professional_id) desc, random()
  limit 1;
  if v_pro is null then raise exception 'horario_ocupado'; end if;

  update appointments
     set starts_at = p_start, ends_at = p_start + make_interval(mins => v_svc.duration_min),
         professional_id = v_pro, status = v_appt.status
   where id = p_id;
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_appt.salon_id, auth.uid(), 'reschedule', 'appointments', p_id,
          jsonb_build_object('antes', v_appt.starts_at, 'despues', p_start));
exception when exclusion_violation then
  raise exception 'horario_ocupado';
end $$;
revoke all on function staff_reschedule(uuid, timestamptz, uuid) from public, anon;
grant execute on function staff_reschedule(uuid, timestamptz, uuid) to authenticated;

create function staff_customers()
returns table (id uuid, full_name text, phone text, address text, created_at timestamptz,
               total bigint, ultima timestamptz, proxima timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth_role() not in ('admin', 'reception') or auth_role() is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return query
  select c.id, c.full_name, c.phone, c.address, c.created_at,
         count(a.id) filter (where a.status <> 'cancelled'),
         max(a.starts_at) filter (where a.starts_at <= now() and a.status = 'completed'),
         min(a.starts_at) filter (where a.starts_at > now() and a.status in ('pending', 'confirmed'))
  from customers c
  left join appointments a on a.customer_id = c.id
  where c.salon_id = auth_salon()
  group by c.id
  order by c.created_at desc
  limit 1000;
end $$;
revoke all on function staff_customers() from public, anon;
grant execute on function staff_customers() to authenticated;

-- ---------- Avisos en vivo para el panel (Supabase Realtime respeta RLS) ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table appointments;
  end if;
end $$;

-- ---------- Profesional inicial, para que la agenda funcione desde el primer día ----------
with s as (select id from salons where slug = 'spazio'),
pro as (
  insert into professionals (salon_id, full_name)
  select s.id, 'Equipo Spazio' from s
  returning id, salon_id
),
srv as (
  insert into professional_services (professional_id, service_id)
  select pro.id, sv.id from pro join services sv on sv.salon_id = pro.salon_id
  returning professional_id
)
insert into professional_schedules (professional_id, weekday, starts, ends)
select pro.id, h.weekday, h.opens, h.closes from pro join salon_hours h on h.salon_id = pro.salon_id;
