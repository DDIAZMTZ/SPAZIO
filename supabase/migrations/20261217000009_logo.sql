-- Spazio Beauty & Nails · 9 Logo administrable desde el panel
--
-- * La administración sube un logo nuevo y la web, el panel y las ventanas de reserva lo muestran.
-- * El archivo vive en el bucket público 'web', carpeta marca/ (WebP o PNG, para conservar la transparencia).
-- * La tabla de salones no se abre a escritura: el cambio pasa por cambiar_logo(), que comprueba el rol
--   y que el archivo exista, y devuelve el logo anterior para que el panel borre ese archivo.
-- * El visitante lee solo la ruta del logo con public_marca().

alter table salons
  add column logo_path text check (logo_path ~ '^marca/[0-9a-f-]{36}\.(webp|png)$');

-- ---------- Archivos: el bucket acepta PNG y la carpeta marca/ ----------
update storage.buckets
   set allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
 where id = 'web';

drop policy if exists web_admin_insert on storage.objects;
create policy web_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'web' and public.auth_role() = 'admin'
              and (name ~ '^(galeria|promociones)/[0-9a-f-]{36}\.(webp|jpg)$'
                   or name ~ '^marca/[0-9a-f-]{36}\.(webp|png)$'));

-- ---------- Cambiar el logo (solo administración) ----------
-- p_path null vuelve al logo original de la web. Devuelve la ruta que tenía antes (o null).
create function cambiar_logo(p_path text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_salon uuid := auth_salon();
  v_antes text;
begin
  if auth_role() is distinct from 'admin' or v_salon is null then
    raise exception 'no_autorizado';
  end if;
  if p_path is not null and not exists (select 1 from storage.objects where bucket_id = 'web' and name = p_path) then
    raise exception 'archivo_no_encontrado';
  end if;
  select logo_path into v_antes from salons where id = v_salon for update;
  update salons set logo_path = p_path where id = v_salon;
  insert into audit_log (salon_id, actor_id, action, entity, entity_id, diff)
  values (v_salon, auth.uid(), 'update', 'salons', v_salon,
          jsonb_build_object('antes', jsonb_build_object('logo_path', v_antes),
                             'despues', jsonb_build_object('logo_path', p_path)));
  return v_antes;
end $$;
revoke all on function cambiar_logo(text) from public, anon;
grant execute on function cambiar_logo(text) to authenticated;

-- ---------- Lectura pública ----------
create function public_marca(p_salon_slug text default 'spazio')
returns table (logo_path text)
language sql stable security definer set search_path = public as $$
  select s.logo_path from salons s where s.slug = p_salon_slug
$$;
revoke all on function public_marca(text) from public;
grant execute on function public_marca(text) to anon, authenticated;
