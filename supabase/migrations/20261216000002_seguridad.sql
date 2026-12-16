-- Spazio Beauty & Nails · 2/4 Seguridad: RLS, permisos y auditoría
-- Principio: el navegador nunca es de confianza. Todo permiso se decide aquí.
-- El rol se lee SIEMPRE de profiles, nunca de user_metadata (que el usuario puede editar).

-- Las funciones nuevas no quedan ejecutables por nadie hasta que se concedan a propósito.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- RLS en todas las tablas: sin política, sin acceso.
alter table salons enable row level security;
alter table profiles enable row level security;
alter table specialties enable row level security;
alter table professional_specialties enable row level security;
alter table services enable row level security;
alter table professional_services enable row level security;
alter table salon_hours enable row level security;
alter table professional_schedules enable row level security;
alter table time_off enable row level security;
alter table appointments enable row level security;
alter table notifications enable row level security;
alter table audit_log enable row level security;

-- El visitante anónimo no toca tablas: el catálogo público sale por una función de solo lectura.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
-- TRUNCATE no pasa por RLS: nadie desde la API.
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Ayudantes: salón y rol del usuario actual, leídos de la base de datos.
create function auth_salon() returns uuid
language sql stable security definer set search_path = public as $$
  select salon_id from profiles where id = auth.uid() and active
$$;

create function auth_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

revoke all on function auth_salon() from public, anon;
revoke all on function auth_role() from public, anon;
grant execute on function auth_salon() to authenticated;
grant execute on function auth_role() to authenticated;

-- ---------- Salones ----------
create policy salons_read on salons for select to authenticated
  using (id = auth_salon());

-- ---------- Perfiles ----------
create policy profiles_read on profiles for select to authenticated using (
  id = auth.uid() or (salon_id = auth_salon() and auth_role() in ('admin', 'reception'))
);

-- El usuario solo puede editar nombre, teléfono y su autorización de WhatsApp; el rol nunca.
revoke insert, update, delete on profiles from authenticated;
grant update (full_name, phone, whatsapp_opt_in) on profiles to authenticated;
create policy profiles_update_self on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------- Especialidades ----------
create policy specialties_read on specialties for select to authenticated
  using (salon_id = auth_salon());
create policy specialties_admin on specialties for all to authenticated
  using (salon_id = auth_salon() and auth_role() = 'admin')
  with check (salon_id = auth_salon() and auth_role() = 'admin');

create policy pro_specialties_read on professional_specialties for select to authenticated using (
  professional_id = auth.uid() or auth_role() in ('admin', 'reception')
);
create policy pro_specialties_admin on professional_specialties for all to authenticated
  using (auth_role() = 'admin'
         and exists (select 1 from profiles p where p.id = professional_id and p.salon_id = auth_salon()))
  with check (auth_role() = 'admin'
         and exists (select 1 from profiles p where p.id = professional_id and p.salon_id = auth_salon()));

-- ---------- Servicios ----------
create policy services_read on services for select to authenticated using (
  salon_id = auth_salon() and (active or auth_role() = 'admin')
);
create policy services_admin on services for all to authenticated
  using (salon_id = auth_salon() and auth_role() = 'admin')
  with check (salon_id = auth_salon() and auth_role() = 'admin');

create policy pro_services_read on professional_services for select to authenticated using (
  professional_id = auth.uid() or auth_role() in ('admin', 'reception')
);
create policy pro_services_admin on professional_services for all to authenticated
  using (auth_role() = 'admin'
         and exists (select 1 from profiles p where p.id = professional_id and p.salon_id = auth_salon()))
  with check (auth_role() = 'admin'
         and exists (select 1 from profiles p where p.id = professional_id and p.salon_id = auth_salon()));

-- ---------- Horarios ----------
create policy salon_hours_read on salon_hours for select to authenticated
  using (salon_id = auth_salon());
create policy salon_hours_admin on salon_hours for all to authenticated
  using (salon_id = auth_salon() and auth_role() = 'admin')
  with check (salon_id = auth_salon() and auth_role() = 'admin');

create policy pro_schedules_read on professional_schedules for select to authenticated using (
  professional_id = auth.uid()
  or (auth_role() in ('admin', 'reception')
      and exists (select 1 from profiles p where p.id = professional_id and p.salon_id = auth_salon()))
);
create policy pro_schedules_admin on professional_schedules for all to authenticated
  using (auth_role() = 'admin'
         and exists (select 1 from profiles p where p.id = professional_id and p.salon_id = auth_salon()))
  with check (auth_role() = 'admin'
         and exists (select 1 from profiles p where p.id = professional_id and p.salon_id = auth_salon()));

create policy time_off_read on time_off for select to authenticated using (
  salon_id = auth_salon()
  and (professional_id = auth.uid() or auth_role() in ('admin', 'reception'))
);
create policy time_off_staff on time_off for all to authenticated
  using (salon_id = auth_salon() and auth_role() in ('admin', 'reception'))
  with check (salon_id = auth_salon() and auth_role() in ('admin', 'reception'));

-- ---------- Citas: solo lectura directa; crear, cancelar y cambiar estado van por funciones ----------
create policy appt_read on appointments for select to authenticated using (
  salon_id = auth_salon()
  and (client_id = auth.uid() or professional_id = auth.uid() or auth_role() in ('admin', 'reception'))
);
revoke insert, update, delete on appointments from authenticated;

-- ---------- Notificaciones: solo el servidor (clave de servicio) ----------
revoke all on notifications from authenticated;

-- ---------- Auditoría: solo el administrador lee; nadie escribe desde el navegador ----------
create policy audit_read on audit_log for select to authenticated
  using (salon_id = auth_salon() and auth_role() = 'admin');
revoke insert, update, delete on audit_log from authenticated;

-- ---------- Registro de auditoría automático ----------
create function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_salon uuid;
  v_id uuid;
begin
  if tg_op = 'DELETE' then
    v_id := (to_jsonb(old) ->> 'id')::uuid;
    v_salon := (to_jsonb(old) ->> 'salon_id')::uuid;
  else
    v_id := (to_jsonb(new) ->> 'id')::uuid;
    v_salon := (to_jsonb(new) ->> 'salon_id')::uuid;
  end if;
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (
    v_salon, auth.uid(), lower(tg_op), tg_table_name, v_id,
    jsonb_build_object(
      'antes', case when tg_op <> 'INSERT' then to_jsonb(old) end,
      'despues', case when tg_op <> 'DELETE' then to_jsonb(new) end
    )
  );
  return coalesce(new, old);
end $$;

create trigger audit_services after insert or update or delete on services
  for each row execute function audit_row();
create trigger audit_profiles_role after update of role, active, salon_id on profiles
  for each row when (old.role is distinct from new.role
                     or old.active is distinct from new.active
                     or old.salon_id is distinct from new.salon_id)
  execute function audit_row();
create trigger audit_salon_hours after insert or update or delete on salon_hours
  for each row execute function audit_row();

-- ---------- Alta de usuarios: todo registro público nace como cliente ----------
-- De user_metadata solo se toman datos no sensibles (nombre, teléfono, consentimientos) al crear la cuenta.
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_salon uuid;
  v_name text;
  v_phone text;
  v_wa boolean;
begin
  select id into v_salon from salons order by created_at limit 1;
  v_name := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)), 120);
  if length(v_name) < 2 then v_name := 'Cliente'; end if;
  v_phone := regexp_replace(coalesce(new.raw_user_meta_data ->> 'phone', ''), '[^0-9+]', '', 'g');
  if v_phone !~ '^\+?[0-9]{7,15}$' then v_phone := null; end if;
  v_wa := coalesce((new.raw_user_meta_data ->> 'whatsapp_opt_in')::boolean, false);

  insert into profiles (id, salon_id, role, full_name, phone, whatsapp_opt_in, whatsapp_opt_in_at, privacy_accepted_at)
  values (
    new.id, v_salon, 'client', v_name, v_phone, v_wa,
    case when v_wa then now() end,
    case when coalesce((new.raw_user_meta_data ->> 'privacy_accepted')::boolean, false) then now() end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Si el cliente cambia su autorización de WhatsApp, se guarda la fecha.
create function stamp_whatsapp_opt_in() returns trigger
language plpgsql as $$
begin
  if new.whatsapp_opt_in is distinct from old.whatsapp_opt_in then
    new.whatsapp_opt_in_at := now();
  end if;
  return new;
end $$;

create trigger profiles_whatsapp_opt_in before update of whatsapp_opt_in on profiles
  for each row execute function stamp_whatsapp_opt_in();
