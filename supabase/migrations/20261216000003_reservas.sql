-- Spazio Beauty & Nails · 3/4 Agendamiento
-- La disponibilidad se calcula en el servidor y la reserva se valida otra vez al guardar.
-- Mostrar un horario libre no garantiza reservarlo: la garantía es la restricción de exclusión.

-- ---------- Catálogo público (visitantes sin cuenta): solo columnas públicas ----------
create function public_catalog(p_salon_slug text default 'spazio')
returns table (
  id uuid, name text, description text, category text, category_slug text,
  duration_min int, price_cop int
)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.description, sp.name, sp.slug, s.duration_min, s.price_cop
  from services s
  join specialties sp on sp.id = s.specialty_id
  join salons sa on sa.id = s.salon_id
  where sa.slug = p_salon_slug and s.active
  order by sp.sort_order, s.sort_order, s.name
$$;
revoke all on function public_catalog(text) from public;
grant execute on function public_catalog(text) to anon, authenticated;

-- ---------- Profesionales que atienden un servicio (solo id y nombre) ----------
create function list_professionals(p_service uuid)
returns table (id uuid, full_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name
  from professional_services ps
  join profiles p on p.id = ps.professional_id
  join services s on s.id = ps.service_id
  where ps.service_id = p_service
    and p.active and p.role in ('professional', 'admin', 'reception')
    and p.salon_id = auth_salon()
    and s.salon_id = auth_salon() and s.active
  order by p.full_name
$$;
revoke all on function list_professionals(uuid) from public, anon;
grant execute on function list_professionals(uuid) to authenticated;

-- ---------- Horarios libres ----------
-- 1) horario del salón ese día · 2) cruce con el horario del profesional
-- 3) menos bloqueos · 4) menos citas activas · 5) espacios cada 15 minutos que alcancen para el servicio
create function get_availability(p_service uuid, p_professional uuid, p_date date)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  v_salon uuid := auth_salon();
  v_tz text;
  v_dur interval;
  v_dow int := extract(dow from p_date);
begin
  if v_salon is null then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  select make_interval(mins => duration_min) into v_dur
  from services where id = p_service and salon_id = v_salon and active;
  if not found then raise exception 'servicio_invalido'; end if;

  if not exists (
    select 1 from professional_services ps join profiles p on p.id = ps.professional_id
    where ps.professional_id = p_professional and ps.service_id = p_service
      and p.active and p.salon_id = v_salon
  ) then
    raise exception 'profesional_invalido';
  end if;

  select timezone into v_tz from salons where id = v_salon;
  if p_date < (now() at time zone v_tz)::date or p_date > (now() at time zone v_tz)::date + 90 then
    return;
  end if;

  return query
  with ventanas as (
    select greatest(h.opens, s.starts) as desde, least(h.closes, s.ends) as hasta
    from salon_hours h
    join professional_schedules s on s.professional_id = p_professional and s.weekday = v_dow
    where h.salon_id = v_salon and h.weekday = v_dow
      and greatest(h.opens, s.starts) < least(h.closes, s.ends)
  ),
  espacios as (
    select distinct (g at time zone v_tz) as inicio
    from ventanas v,
         generate_series(p_date + v.desde, p_date + v.hasta - v_dur, interval '15 minutes') g
  )
  select e.inicio
  from espacios e
  where e.inicio >= now() + interval '30 minutes'
    and e.inicio <= now() + interval '90 days'
    and not exists (
      select 1 from time_off t
      where t.salon_id = v_salon
        and (t.professional_id is null or t.professional_id = p_professional)
        and t.during && tstzrange(e.inicio, e.inicio + v_dur)
    )
    and not exists (
      select 1 from appointments a
      where a.professional_id = p_professional
        and a.status in ('pending', 'confirmed', 'in_service')
        and tstzrange(a.starts_at, a.ends_at) && tstzrange(e.inicio, e.inicio + v_dur)
    )
  order by e.inicio;
end $$;
revoke all on function get_availability(uuid, uuid, date) from public, anon;
grant execute on function get_availability(uuid, uuid, date) to authenticated;

-- ---------- Reserva atómica ----------
create function book_appointment(
  p_service uuid, p_professional uuid, p_start timestamptz, p_client uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_me profiles;
  v_svc services;
  v_salon salons;
  v_end timestamptz;
  v_client uuid;
  v_id uuid;
  v_local timestamp;
  v_local_end timestamp;
begin
  select * into v_me from profiles where id = auth.uid() and active;
  if not found then raise exception 'no_autorizado' using errcode = '42501'; end if;

  v_client := coalesce(p_client, v_me.id);
  if v_client <> v_me.id and v_me.role not in ('admin', 'reception') then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if not exists (select 1 from profiles where id = v_client and salon_id = v_me.salon_id and active) then
    raise exception 'cliente_invalido';
  end if;

  select * into v_svc from services where id = p_service and salon_id = v_me.salon_id and active;
  if not found then raise exception 'servicio_invalido'; end if;

  if not exists (
    select 1 from professional_services ps join profiles p on p.id = ps.professional_id
    where ps.professional_id = p_professional and ps.service_id = p_service
      and p.active and p.salon_id = v_me.salon_id
  ) then
    raise exception 'profesional_invalido';
  end if;

  if p_start < now() + interval '30 minutes' or p_start > now() + interval '90 days' then
    raise exception 'fecha_invalida';
  end if;

  select * into v_salon from salons where id = v_me.salon_id;

  -- Límite de abuso: citas activas futuras por cliente.
  if (select count(*) from appointments
      where client_id = v_client and status in ('pending', 'confirmed') and starts_at > now())
     >= v_salon.max_active_appointments then
    raise exception 'limite_citas';
  end if;

  v_end := p_start + make_interval(mins => v_svc.duration_min);
  v_local := p_start at time zone v_salon.timezone;
  v_local_end := v_end at time zone v_salon.timezone;

  if v_local::date <> v_local_end::date
     or not exists (
       select 1 from salon_hours h
       where h.salon_id = v_me.salon_id and h.weekday = extract(dow from v_local)
         and v_local::time >= h.opens and v_local_end::time <= h.closes)
     or not exists (
       select 1 from professional_schedules s
       where s.professional_id = p_professional and s.weekday = extract(dow from v_local)
         and v_local::time >= s.starts and v_local_end::time <= s.ends)
     or exists (
       select 1 from time_off t
       where t.salon_id = v_me.salon_id
         and (t.professional_id is null or t.professional_id = p_professional)
         and t.during && tstzrange(p_start, v_end)) then
    raise exception 'fuera_de_horario';
  end if;

  insert into appointments (salon_id, client_id, professional_id, service_id, starts_at, ends_at, price_cop, created_by)
  values (v_me.salon_id, v_client, p_professional, p_service, p_start, v_end, v_svc.price_cop, v_me.id)
  returning id into v_id;

  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_me.salon_id, v_me.id, 'book', 'appointments', v_id,
          jsonb_build_object('service', p_service, 'professional', p_professional, 'starts_at', p_start));

  return v_id;
exception when exclusion_violation then
  raise exception 'horario_ocupado';
end $$;
revoke all on function book_appointment(uuid, uuid, timestamptz, uuid) from public, anon;
grant execute on function book_appointment(uuid, uuid, timestamptz, uuid) to authenticated;

-- ---------- Cancelar ----------
create function cancel_appointment(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me profiles;
  v_appt appointments;
  v_hours int;
begin
  select * into v_me from profiles where id = auth.uid() and active;
  if not found then raise exception 'no_autorizado' using errcode = '42501'; end if;

  select * into v_appt from appointments where id = p_id and salon_id = v_me.salon_id for update;
  if not found then raise exception 'cita_invalida'; end if;

  if v_me.role = 'client' then
    if v_appt.client_id <> v_me.id then raise exception 'no_autorizado' using errcode = '42501'; end if;
    select cancel_hours into v_hours from salons where id = v_me.salon_id;
    if v_appt.starts_at < now() + make_interval(hours => v_hours) then
      raise exception 'fuera_de_plazo';
    end if;
  elsif v_me.role = 'professional' and v_appt.professional_id <> v_me.id then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if v_appt.status not in ('pending', 'confirmed') then
    raise exception 'estado_invalido';
  end if;

  update appointments set status = 'cancelled' where id = p_id;

  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_me.salon_id, v_me.id, 'cancel', 'appointments', p_id,
          jsonb_build_object('antes', v_appt.status, 'despues', 'cancelled'));
end $$;
revoke all on function cancel_appointment(uuid) from public, anon;
grant execute on function cancel_appointment(uuid) to authenticated;

-- ---------- Cambiar estado (personal del salón) ----------
create function set_appointment_status(p_id uuid, p_status appt_status)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me profiles;
  v_appt appointments;
begin
  select * into v_me from profiles where id = auth.uid() and active;
  if not found or v_me.role = 'client' then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_status not in ('confirmed', 'in_service', 'completed', 'no_show', 'cancelled') then
    raise exception 'estado_invalido';
  end if;

  select * into v_appt from appointments where id = p_id and salon_id = v_me.salon_id for update;
  if not found then raise exception 'cita_invalida'; end if;
  if v_me.role = 'professional' and v_appt.professional_id <> v_me.id then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if v_appt.status in ('cancelled', 'completed') and v_me.role <> 'admin' then
    raise exception 'estado_invalido';
  end if;

  update appointments set status = p_status where id = p_id;

  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_me.salon_id, v_me.id, 'status', 'appointments', p_id,
          jsonb_build_object('antes', v_appt.status, 'despues', p_status));
exception when exclusion_violation then
  raise exception 'horario_ocupado';
end $$;
revoke all on function set_appointment_status(uuid, appt_status) from public, anon;
grant execute on function set_appointment_status(uuid, appt_status) to authenticated;

-- ---------- Mis citas (cliente) ----------
create function my_appointments()
returns table (
  id uuid, starts_at timestamptz, ends_at timestamptz, status appt_status, price_cop int,
  service_name text, professional_name text, can_cancel boolean
)
language sql stable security definer set search_path = public as $$
  select a.id, a.starts_at, a.ends_at, a.status, a.price_cop, s.name, p.full_name,
         (a.status in ('pending', 'confirmed')
          and a.starts_at >= now() + make_interval(hours => sa.cancel_hours)) as can_cancel
  from appointments a
  join services s on s.id = a.service_id
  join profiles p on p.id = a.professional_id
  join salons sa on sa.id = a.salon_id
  where a.client_id = auth.uid()
  order by a.starts_at desc
  limit 50
$$;
revoke all on function my_appointments() from public, anon;
grant execute on function my_appointments() to authenticated;

-- ---------- Agenda del personal ----------
-- Profesional: solo sus citas. Recepción y administrador: todas las del salón.
create function staff_agenda(p_from timestamptz, p_to timestamptz)
returns table (
  id uuid, starts_at timestamptz, ends_at timestamptz, status appt_status, price_cop int,
  service_name text, professional_id uuid, professional_name text, client_name text, client_phone text
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me profiles;
begin
  -- Columnas calificadas: los nombres de salida (id, status...) también son variables en plpgsql.
  select pf.* into v_me from profiles pf where pf.id = auth.uid() and pf.active;
  if not found or v_me.role = 'client' then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_to <= p_from or p_to - p_from > interval '31 days' then
    raise exception 'rango_invalido';
  end if;

  return query
  select a.id, a.starts_at, a.ends_at, a.status,
         case when v_me.role = 'professional' then null else a.price_cop end,
         s.name, a.professional_id, pr.full_name, c.full_name, c.phone
  from appointments a
  join services s on s.id = a.service_id
  join profiles pr on pr.id = a.professional_id
  join profiles c on c.id = a.client_id
  where a.salon_id = v_me.salon_id
    and a.starts_at >= p_from and a.starts_at < p_to
    and (v_me.role in ('admin', 'reception') or a.professional_id = v_me.id)
  order by a.starts_at, pr.full_name;
end $$;
revoke all on function staff_agenda(timestamptz, timestamptz) from public, anon;
grant execute on function staff_agenda(timestamptz, timestamptz) to authenticated;

-- ---------- Herramientas del administrador (solo desde el SQL Editor de Supabase) ----------
-- No se conceden a ningún rol de la API: se ejecutan como postgres en el panel.

-- Cambia el rol de un usuario por su correo. Ej.: select asignar_rol('ana@correo.com', 'admin');
create function asignar_rol(p_email text, p_role app_role)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set role = p_role
  where id = (select id from auth.users where lower(email) = lower(p_email));
  if not found then raise exception 'No existe un usuario con el correo %', p_email; end if;
end $$;
revoke all on function asignar_rol(text, app_role) from public, anon, authenticated;

-- Convierte a un usuario en profesional, le asigna todos los servicios de sus especialidades
-- y le copia el horario del salón como horario individual.
-- Ej.: select configurar_profesional('maria@correo.com', array['unas']);
create function configurar_profesional(p_email text, p_specialties text[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pro profiles;
begin
  select p.* into v_pro from profiles p join auth.users u on u.id = p.id
  where lower(u.email) = lower(p_email);
  if not found then raise exception 'No existe un usuario con el correo %', p_email; end if;

  if v_pro.role = 'client' then
    update profiles set role = 'professional' where id = v_pro.id;
  end if;

  insert into professional_specialties (professional_id, specialty_id)
  select v_pro.id, sp.id from specialties sp
  where sp.salon_id = v_pro.salon_id and sp.slug = any (p_specialties)
  on conflict do nothing;

  insert into professional_services (professional_id, service_id)
  select v_pro.id, s.id from services s
  join specialties sp on sp.id = s.specialty_id
  where s.salon_id = v_pro.salon_id and sp.slug = any (p_specialties)
  on conflict do nothing;

  if not exists (select 1 from professional_schedules where professional_id = v_pro.id) then
    insert into professional_schedules (professional_id, weekday, starts, ends)
    select v_pro.id, h.weekday, h.opens, h.closes from salon_hours h where h.salon_id = v_pro.salon_id;
  end if;
end $$;
revoke all on function configurar_profesional(text, text[]) from public, anon, authenticated;
