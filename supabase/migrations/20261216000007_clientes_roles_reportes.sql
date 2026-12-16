-- Spazio Beauty & Nails · 7 Mis reservas sin cuenta, permisos del profesional, usuarios y reportes
--
-- * El cliente consulta sus reservas con nombre + celular (sin contraseña) y puede reagendar o cancelar.
--   Para cambiar una reserva hace falta además su código, así que adivinar un celular no basta para tocarla.
--   Las consultas fallidas se limitan por conexión (la IP se guarda solo como hash).
-- * El profesional define su horario individual y bloquea su propio tiempo (documento de arquitectura, CU-07).
-- * El administrador gestiona usuarios y roles (CU-12) y ve reportes (CU-13).

-- ---------- Registro de consultas de clientes (límite de intentos) ----------
create table customer_lookups (
  id bigint generated always as identity primary key,
  ip_hash text,
  phone text,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index customer_lookups_ip_idx on customer_lookups (ip_hash, created_at);
create index customer_lookups_phone_idx on customer_lookups (phone, created_at);
alter table customer_lookups enable row level security;
revoke all on customer_lookups from anon, authenticated;

-- ---------- Ayudantes internos ----------
create function normalizar_nombre(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(lower(translate(trim(coalesce(p, '')), 'áéíóúüñÁÉÍÓÚÜÑàèìòùÀÈÌÒÙ', 'aeiouunaeiouunaeiouaeiou')), '\s+', ' ', 'g')
$$;
revoke all on function normalizar_nombre(text) from public, anon, authenticated;

create function ip_hash_actual() returns text
language sql stable set search_path = public as $$
  select md5(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''))
$$;
revoke all on function ip_hash_actual() from public, anon, authenticated;

-- Devuelve el cliente si el celular existe y el primer nombre coincide. Registra el intento.
create function cliente_por_datos(p_salon uuid, p_name text, p_phone text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := normalizar_telefono(p_phone);
  v_ip text := ip_hash_actual();
  v_nombre text := split_part(normalizar_nombre(p_name), ' ', 1);
  v_cust customers;
begin
  -- 10 consultas fallidas por hora desde la misma conexión, o 30 sobre el mismo celular
  if (select count(*) from customer_lookups l
      where not l.ok and l.created_at > now() - interval '1 hour' and v_ip is not null and l.ip_hash = v_ip) >= 10
     or (select count(*) from customer_lookups l
      where not l.ok and l.created_at > now() - interval '1 hour' and v_phone is not null and l.phone = v_phone) >= 30 then
    raise exception 'demasiados_intentos';
  end if;
  if v_phone is not null and length(v_nombre) >= 2 then
    select * into v_cust from customers c where c.salon_id = p_salon and c.phone = v_phone;
  end if;
  insert into customer_lookups (ip_hash, phone, ok)
  values (v_ip, v_phone, v_cust.id is not null and split_part(normalizar_nombre(v_cust.full_name), ' ', 1) = v_nombre);
  if v_cust.id is not null and split_part(normalizar_nombre(v_cust.full_name), ' ', 1) = v_nombre then
    return v_cust.id;
  end if;
  return null;
end $$;
revoke all on function cliente_por_datos(uuid, text, text) from public, anon, authenticated;

-- ---------- Mis reservas (visitantes sin cuenta) ----------
create function public_my_appointments(p_name text, p_phone text, p_salon_slug text default 'spazio')
returns table (code text, starts_at timestamptz, ends_at timestamptz, status appt_status,
               service_id uuid, service_name text, duration_min int, price_cop int,
               can_change boolean, cancel_hours int)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_salon salons;
  v_cust uuid;
begin
  select * into v_salon from salons where slug = p_salon_slug;
  if not found then raise exception 'salon_invalido'; end if;
  v_cust := cliente_por_datos(v_salon.id, p_name, p_phone);
  if v_cust is null then return; end if; -- sin coincidencia: lista vacía (el intento queda registrado)
  return query
  select a.code, a.starts_at, a.ends_at, a.status, a.service_id, s.name, s.duration_min, a.price_cop,
         (a.status in ('pending', 'confirmed') and a.starts_at >= now() + make_interval(hours => v_salon.cancel_hours)),
         v_salon.cancel_hours
  from appointments a join services s on s.id = a.service_id
  where a.customer_id = v_cust and a.starts_at > now() - interval '60 days'
  order by (a.starts_at >= now()) desc,
           case when a.starts_at >= now() then a.starts_at end asc,
           a.starts_at desc
  limit 30;
end $$;
revoke all on function public_my_appointments(text, text, text) from public;
grant execute on function public_my_appointments(text, text, text) to anon, authenticated;

-- Cita del cliente lista para modificar (valida código, nombre, celular y plazo)
create function cita_del_cliente(p_code text, p_name text, p_phone text, p_salon_slug text)
returns appointments
language plpgsql security definer set search_path = public as $$
declare
  v_salon salons;
  v_cust uuid;
  v_appt appointments;
begin
  select * into v_salon from salons where slug = p_salon_slug;
  if not found then raise exception 'salon_invalido'; end if;
  v_cust := cliente_por_datos(v_salon.id, p_name, p_phone);
  select * into v_appt from appointments
   where code = upper(trim(coalesce(p_code, ''))) and customer_id = v_cust and salon_id = v_salon.id
   for update;
  if not found then raise exception 'cita_invalida'; end if;
  if v_appt.status not in ('pending', 'confirmed') then raise exception 'estado_invalido'; end if;
  if v_appt.starts_at < now() + make_interval(hours => v_salon.cancel_hours) then raise exception 'fuera_de_plazo'; end if;
  return v_appt;
end $$;
revoke all on function cita_del_cliente(text, text, text, text) from public, anon, authenticated;

create function public_cancel(p_code text, p_name text, p_phone text, p_salon_slug text default 'spazio')
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_appt appointments;
begin
  v_appt := cita_del_cliente(p_code, p_name, p_phone, p_salon_slug);
  update appointments set status = 'cancelled' where id = v_appt.id;
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_appt.salon_id, null, 'cancel_web', 'appointments', v_appt.id,
          jsonb_build_object('antes', v_appt.status, 'starts_at', v_appt.starts_at));
end $$;
revoke all on function public_cancel(text, text, text, text) from public;
grant execute on function public_cancel(text, text, text, text) to anon, authenticated;

-- Reagendar: libera su espacio y toma el nuevo en la misma transacción. Vuelve a quedar por confirmar.
create function public_reschedule(p_code text, p_name text, p_phone text, p_start timestamptz,
                                  p_salon_slug text default 'spazio')
returns table (code text, starts_at timestamptz, ends_at timestamptz, service_name text, status appt_status)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_salon salons;
  v_appt appointments;
  v_svc services;
  v_pro uuid;
begin
  select * into v_salon from salons where slug = p_salon_slug;
  v_appt := cita_del_cliente(p_code, p_name, p_phone, p_salon_slug);
  select * into v_svc from services where id = v_appt.service_id;

  update appointments set status = 'cancelled' where id = v_appt.id;
  select s.professional_id into v_pro
  from slots_disponibles(v_salon.id, v_appt.service_id, (p_start at time zone v_salon.timezone)::date, null,
                         make_interval(mins => v_salon.min_notice_min)) s
  where s.inicio = p_start
  order by (s.professional_id = v_appt.professional_id) desc, random()
  limit 1;
  if v_pro is null then raise exception 'horario_ocupado'; end if;

  update appointments
     set starts_at = p_start, ends_at = p_start + make_interval(mins => v_svc.duration_min),
         professional_id = v_pro, status = 'pending'
   where id = v_appt.id;
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_appt.salon_id, null, 'reschedule_web', 'appointments', v_appt.id,
          jsonb_build_object('antes', v_appt.starts_at, 'despues', p_start));
  return query
    select a.code, a.starts_at, a.ends_at, v_svc.name, a.status from appointments a where a.id = v_appt.id;
exception when exclusion_violation then
  raise exception 'horario_ocupado';
end $$;
revoke all on function public_reschedule(text, text, text, timestamptz, text) from public;
grant execute on function public_reschedule(text, text, text, timestamptz, text) to anon, authenticated;

-- ---------- El profesional maneja su horario y sus bloqueos ----------
create policy pro_schedules_self on professional_schedules for all to authenticated
  using (auth_role() = 'professional' and professional_id = mi_profesional())
  with check (auth_role() = 'professional' and professional_id = mi_profesional());

create policy time_off_self on time_off for all to authenticated
  using (auth_role() = 'professional' and salon_id = auth_salon() and professional_id = mi_profesional())
  with check (auth_role() = 'professional' and salon_id = auth_salon() and professional_id = mi_profesional());

-- ---------- Usuarios del panel (solo administración) ----------
create function staff_users()
returns table (id uuid, email text, full_name text, role app_role, active boolean,
               created_at timestamptz, last_sign_in_at timestamptz, professional_id uuid)
language plpgsql stable security definer set search_path = public, auth as $$
#variable_conflict use_column
begin
  if auth_role() is distinct from 'admin' then raise exception 'no_autorizado' using errcode = '42501'; end if;
  return query
  select p.id, u.email::text, p.full_name, p.role, p.active, p.created_at, u.last_sign_in_at, pr.id
  from profiles p
  join auth.users u on u.id = p.id
  left join professionals pr on pr.profile_id = p.id
  where p.salon_id = auth_salon() and p.role <> 'client'
  order by p.active desc, p.role, p.full_name;
end $$;
revoke all on function staff_users() from public, anon;
grant execute on function staff_users() to authenticated;

-- Cambia rol, estado, nombre y ficha de profesional enlazada. No permite quitarse el acceso a sí mismo.
create function staff_update_user(p_id uuid, p_full_name text, p_role app_role, p_active boolean,
                                  p_professional uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_salon uuid := auth_salon();
  v_name text := nullif(regexp_replace(trim(coalesce(p_full_name, '')), '\s+', ' ', 'g'), '');
begin
  if auth_role() is distinct from 'admin' then raise exception 'no_autorizado' using errcode = '42501'; end if;
  if not exists (select 1 from profiles where id = p_id and salon_id = v_salon) then raise exception 'usuario_invalido'; end if;
  if p_id = auth.uid() and (p_role <> 'admin' or not p_active) then raise exception 'no_quitar_propio_acceso'; end if;
  if p_role = 'client' then raise exception 'rol_invalido'; end if;
  if v_name is null or length(v_name) not between 2 and 120 then raise exception 'nombre_invalido'; end if;
  if p_role = 'professional' and p_professional is not null
     and not exists (select 1 from professionals where id = p_professional and salon_id = v_salon) then
    raise exception 'profesional_invalido';
  end if;

  update profiles set full_name = v_name, role = p_role, active = p_active where id = p_id;
  update professionals set profile_id = null where profile_id = p_id;
  if p_role = 'professional' and p_professional is not null then
    update professionals set profile_id = p_id where id = p_professional;
  end if;
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_salon, auth.uid(), 'user_update', 'profiles', p_id,
          jsonb_build_object('rol', p_role, 'activo', p_active, 'profesional', p_professional));
end $$;
revoke all on function staff_update_user(uuid, text, app_role, boolean, uuid) from public, anon;
grant execute on function staff_update_user(uuid, text, app_role, boolean, uuid) to authenticated;

-- ---------- Reportes (solo administración) ----------
create function staff_report(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_salon uuid := auth_salon();
  v_tz text;
  v_desde timestamptz;
  v_hasta timestamptz;
  v_res jsonb;
begin
  if auth_role() is distinct from 'admin' then raise exception 'no_autorizado' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 366 then raise exception 'rango_invalido'; end if;
  select timezone into v_tz from salons where id = v_salon;
  v_desde := p_from::timestamp at time zone v_tz;
  v_hasta := (p_to + 1)::timestamp at time zone v_tz;

  with citas as (
    select a.*, s.name as servicio, p.full_name as profesional
    from appointments a join services s on s.id = a.service_id join professionals p on p.id = a.professional_id
    where a.salon_id = v_salon and a.starts_at >= v_desde and a.starts_at < v_hasta
  ),
  dias as (select d::date as dia from generate_series(p_from, p_to, interval '1 day') d),
  capacidad as ( -- minutos disponibles por profesional: su horario dentro del horario del salón
    select pr.id, sum(extract(epoch from (least(h.closes, sc.ends) - greatest(h.opens, sc.starts))) / 60) as minutos
    from professionals pr
    join professional_schedules sc on sc.professional_id = pr.id
    join salon_hours h on h.salon_id = pr.salon_id and h.weekday = sc.weekday
    join dias on extract(dow from dias.dia) = sc.weekday
    where pr.salon_id = v_salon and pr.active and least(h.closes, sc.ends) > greatest(h.opens, sc.starts)
    group by pr.id
  )
  select jsonb_build_object(
    'total', (select count(*) from citas),
    'por_estado', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from citas group by status) x), '{}'),
    'por_origen', coalesce((select jsonb_object_agg(source, n) from (select source, count(*) n from citas group by source) x), '{}'),
    'ingresos_atendidas', coalesce((select sum(price_cop) from citas where status = 'completed'), 0),
    'ingresos_previstos', coalesce((select sum(price_cop) from citas where status in ('pending', 'confirmed', 'in_service', 'completed')), 0),
    'clientes_nuevos', (select count(*) from customers c where c.salon_id = v_salon and c.created_at >= v_desde and c.created_at < v_hasta),
    'clientes_atendidos', (select count(distinct customer_id) from citas where status = 'completed'),
    'servicios', coalesce((select jsonb_agg(x order by x.citas desc) from (
        select servicio as nombre, count(*) as citas,
               coalesce(sum(price_cop) filter (where status = 'completed'), 0) as ingresos
        from citas where status <> 'cancelled' group by servicio) x), '[]'),
    'profesionales', coalesce((select jsonb_agg(x order by x.citas desc) from (
        select p.full_name as nombre,
               count(c.id) filter (where c.status <> 'cancelled') as citas,
               coalesce(sum(extract(epoch from (c.ends_at - c.starts_at)) / 60) filter (where c.status not in ('cancelled', 'no_show')), 0)::int as minutos,
               coalesce(cap.minutos, 0)::int as capacidad,
               coalesce(sum(c.price_cop) filter (where c.status = 'completed'), 0) as ingresos
        from professionals p
        left join citas c on c.professional_id = p.id
        left join capacidad cap on cap.id = p.id
        where p.salon_id = v_salon and (p.active or c.id is not null)
        group by p.full_name, cap.minutos) x), '[]'),
    'por_dia', coalesce((select jsonb_agg(x order by x.dia) from (
        select dias.dia, count(c.id) filter (where c.status <> 'cancelled') as citas
        from dias left join citas c on (c.starts_at at time zone v_tz)::date = dias.dia
        group by dias.dia) x), '[]')
  ) into v_res;
  return v_res;
end $$;
revoke all on function staff_report(date, date) from public, anon;
grant execute on function staff_report(date, date) to authenticated;
