-- Spazio Beauty & Nails · 8 Galería y promociones administrables desde el panel
--
-- * Galería: la administración sube fotos de trabajos reales y decide cuáles se ven en la web y en qué orden.
-- * Promociones: franja de temporada en el inicio, con fechas de inicio y fin, que se activa y se pausa.
-- * Las fotos viven en el bucket público 'web' de Supabase Storage (carpetas galeria/ y promociones/).
--   Solo la administración sube o borra archivos; el panel convierte cada foto a WebP y le quita los
--   datos EXIF (ubicación GPS, cámara) antes de subirla.
-- * El visitante no lee las tablas: la web pide lo visible por dos funciones de solo lectura.

-- ---------- Galería ----------
create table gallery_photos (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  path text not null unique check (path ~ '^galeria/[0-9a-f-]{36}\.(webp|jpg)$'),
  caption text not null check (char_length(caption) between 2 and 40),   -- etiqueta corta: "Uñas", "Cabello"…
  alt text not null check (char_length(alt) between 3 and 160),          -- descripción para lectores de pantalla
  width int not null check (width between 1 and 4000),
  height int not null check (height between 1 and 4000),
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null default auth.uid()
);
create index gallery_photos_salon on gallery_photos (salon_id, sort_order);

-- ---------- Promociones ----------
create table promotions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 70),
  body text check (char_length(body) <= 220),
  highlight text check (char_length(highlight) <= 14),                  -- sello corto: "20%", "2x1"
  cta text not null default 'reservar' check (cta in ('reservar', 'servicios', 'whatsapp', 'ninguno')),
  service_id uuid references services(id) on delete set null,          -- con cta 'reservar': servicio preseleccionado
  image_path text check (image_path ~ '^promociones/[0-9a-f-]{36}\.(webp|jpg)$'),
  starts_on date not null default ((now() at time zone 'America/Bogota')::date),
  ends_on date,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint promotions_fechas check (ends_on is null or ends_on >= starts_on)
);
create index promotions_salon on promotions (salon_id, starts_on);

-- ---------- Permisos: solo administración, siempre de su salón ----------
alter table gallery_photos enable row level security;
alter table promotions enable row level security;
revoke all on gallery_photos, promotions from anon;
revoke truncate, references, trigger on gallery_photos, promotions from authenticated;

create policy gallery_admin on gallery_photos for all to authenticated
  using (salon_id = auth_salon() and auth_role() = 'admin')
  with check (salon_id = auth_salon() and auth_role() = 'admin');
create policy promotions_admin on promotions for all to authenticated
  using (salon_id = auth_salon() and auth_role() = 'admin')
  with check (salon_id = auth_salon() and auth_role() = 'admin');

create trigger audit_gallery_photos after insert or update or delete on gallery_photos
  for each row execute function audit_row();
create trigger audit_promotions after insert or update or delete on promotions
  for each row execute function audit_row();

-- ---------- Lo que ve el visitante ----------
create function public_gallery(p_salon_slug text default 'spazio')
returns table (path text, caption text, alt text, width int, height int)
language sql stable security definer set search_path = public as $$
  select g.path, g.caption, g.alt, g.width, g.height
  from gallery_photos g join salons s on s.id = g.salon_id
  where s.slug = p_salon_slug and g.active
  order by g.sort_order, g.created_at desc
  limit 24
$$;
revoke all on function public_gallery(text) from public;
grant execute on function public_gallery(text) to anon, authenticated;

-- Promociones vigentes hoy (hora de Colombia). Un servicio oculto no se ofrece como enlace.
create function public_promotions(p_salon_slug text default 'spazio')
returns table (id uuid, title text, body text, highlight text, cta text, service_id uuid, image_path text, ends_on date)
language sql stable security definer set search_path = public as $$
  select p.id, p.title, p.body, p.highlight, p.cta,
         case when sv.active then p.service_id end,
         p.image_path, p.ends_on
  from promotions p
  join salons s on s.id = p.salon_id
  left join services sv on sv.id = p.service_id
  where s.slug = p_salon_slug and p.active
    and p.starts_on <= (now() at time zone 'America/Bogota')::date
    and (p.ends_on is null or p.ends_on >= (now() at time zone 'America/Bogota')::date)
  order by p.sort_order, p.starts_on desc
  limit 3
$$;
revoke all on function public_promotions(text) from public;
grant execute on function public_promotions(text) to anon, authenticated;

-- ---------- Archivos (Supabase Storage) ----------
-- Bucket público de solo lectura: cualquiera ve una foto por su URL, nadie lista el contenido.
-- Máximo 3 MB por archivo y solo WebP o JPEG (el panel ya entrega fotos de ~200–500 KB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('web', 'web', true, 3145728, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy web_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'web' and public.auth_role() = 'admin'
              and name ~ '^(galeria|promociones)/[0-9a-f-]{36}\.(webp|jpg)$');
create policy web_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'web' and public.auth_role() = 'admin')
  with check (bucket_id = 'web' and public.auth_role() = 'admin');
create policy web_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'web' and public.auth_role() = 'admin');
-- Leer la lista de archivos (no la foto en sí, que es pública) también es solo de administración.
create policy web_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'web' and public.auth_role() = 'admin');
