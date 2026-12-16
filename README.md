# Spazio Beauty & Nails

Sitio web y sistema de reservas de Spazio Beauty & Nails (Los Corales, Valledupar).
HTML, CSS y JavaScript sin framework en **Vercel**, y **Supabase** como backend (Postgres, Auth y RLS).

## Qué incluye

**Fase 1: sitio público**

| Ruta | Contenido |
| --- | --- |
| `/` | Portada, quiénes somos, reserva en 4 pasos, servicios, nuestro trabajo, ubicación y horarios |
| `/servicios` | Catálogo por categoría (cabello, uñas, belleza). Se lee de la base de datos cuando Supabase está conectado |
| `/nosotros` | Historia, dirección, horarios, WhatsApp e Instagram |
| `/reservar` | Galería, pasos, ingreso y registro, y preguntas frecuentes |
| `/privacidad` | Política de tratamiento de datos (Ley 1581 de 2012) |

**Fase 2: sistema de reservas**

| Ruta | Rol | Qué hace |
| --- | --- | --- |
| `/app/cliente` | Cliente | Reserva (servicio → profesional → día y hora → confirmar), ve y cancela sus citas |
| `/app/agenda` | Profesional, recepción y administrador | Agenda del día: iniciar, atendida, no asistió y cancelar |

Mientras `js/config.js` no tenga los datos de Supabase, el sitio funciona solo como Fase 1 y `/reservar` invita a agendar por WhatsApp.

## Puesta en marcha

> **En producción:** https://spazio-phi.vercel.app (proyecto `spazio` del equipo SPAZIO en Vercel). Cada push a `main` se despliega solo.
>
> **Estado actual:** el proyecto de Supabase `spazio` (ref. `ttnnvcxtahrwjlglnteb`, región São Paulo) ya está creado, con las 5 migraciones aplicadas y `js/config.js` conectado. La contraseña de la base de datos está en `.env.supabase`, que git ignora y no se sube.

### 1. Supabase

1. En el proyecto de Supabase, abre **SQL Editor** y ejecuta en orden los archivos de `supabase/migrations/`:
   `…01_esquema.sql`, `…02_seguridad.sql`, `…03_reservas.sql`, `…04_datos_iniciales.sql` y `…05_endurecimiento.sql`.
   (Con Supabase CLI: `supabase link` y luego `supabase db push`.)
2. **Authentication → URL Configuration**: en *Site URL* pon el dominio de Vercel (ej. `https://spazio.vercel.app`) y agrégalo también en *Redirect URLs*.
3. **Authentication → Providers → Email**: deja activa la confirmación por correo. En *Password security*, activa el bloqueo de contraseñas filtradas.
4. **Project Settings → API**: copia la *Project URL* y la clave **anon public**.

### 2. Configuración del sitio

Edita `js/config.js`:

```js
supabaseUrl: 'https://TU-PROYECTO.supabase.co',
supabaseAnonKey: 'clave anon public',
whatsapp: '57300XXXXXXX',
```

La clave `anon` es pública por diseño: la seguridad está en las políticas RLS. **Nunca** pongas aquí la clave `service_role`.

### 3. Personal del salón

Todos los registros públicos nacen como **cliente**. El personal se registra normalmente en `/reservar` y luego el administrador ejecuta en el **SQL Editor**:

```sql
-- Profesional de uñas (asigna sus servicios y le copia el horario del salón)
select configurar_profesional('maria@correo.com', array['unas']);
-- Especialidades disponibles: 'cabello', 'unas', 'belleza'

-- Recepción o administrador
select asignar_rol('recepcion@correo.com', 'reception');
select asignar_rol('dueña@correo.com', 'admin');
```

Estas dos funciones no se pueden llamar desde la web: solo desde el panel de Supabase.

### 4. Precios, horarios y bloqueos

Desde **Table Editor**:

- `services`: precio (`price_cop`, en pesos y sin decimales; `0` se muestra como "Valor en el salón"), duración y `active`.
- `salon_hours`: horario del salón (0 = domingo … 6 = sábado). Por defecto, de lunes a sábado de 8:00 a 19:00.
- `professional_schedules`: horario de cada profesional.
- `time_off`: festivos, vacaciones o bloqueos. Si `professional_id` queda vacío, el bloqueo aplica a todo el salón.
- `salons.cancel_hours`: horas mínimas para que el cliente cancele en línea (por defecto 4).

### 5. Fotos

Las fotos de `img/` son provisionales: salen de la maqueta del documento de arquitectura. Para cambiarlas por las del Instagram del salón, reemplaza cada archivo por otro **con el mismo nombre** en formato WebP (unos 800 px de ancho). Para convertir una foto con ImageMagick:

```bash
magick foto.jpg -resize 800x800^ -quality 82 img/unas-manicure.webp
```

## Seguridad aplicada

- **RLS en todas las tablas.** El rol se lee de `profiles` y nunca de `user_metadata`.
- **Escrituras críticas solo por funciones del servidor**: `book_appointment`, `cancel_appointment` y `set_appointment_status`. El navegador no puede escribir directamente en `appointments`.
- **Sin doble reserva**: una restricción `exclude using gist` impide que dos citas activas del mismo profesional se crucen, aunque lleguen al mismo tiempo.
- **Límites de negocio**: máximo 5 citas activas por cliente, reservas con al menos 30 minutos de anticipación y hasta 90 días antes, y cancelación dentro del plazo del salón.
- **Auditoría** (`audit_log`) de reservas, cancelaciones, cambios de estado, cambios de rol, cambios de precios y cambios de horario.
- **Cabeceras en `vercel.json`**: CSP estricta (sin scripts ni estilos en línea), HSTS, `nosniff`, `frame-ancestors 'none'` y `Referrer-Policy`.
- **`supabase-js` servido desde el propio dominio** (`vendor/supabase.js`, versión 2.120.1), sin CDN externa.
- **Sin `innerHTML` con datos de usuario**: todo se pinta con `textContent` (`js/lib/dom.js`).
- **`.vercelignore`**: deja fuera del sitio publicado el SQL, las pruebas y este README.

## Pruebas

```bash
npm install
npm test
```

Aplica las migraciones en un Postgres embebido (PGlite) que emula Supabase y verifica 37 reglas: aislamiento entre clientes, que nadie pueda volverse administrador, el rechazo de reservas cruzadas, los horarios, los límites, que toda tabla tenga RLS y la auditoría.

Para ver el sitio localmente: `npm run dev` y abre `http://localhost:3000`.

## Pendiente (Fases 3 y 4)

- **Notificaciones por WhatsApp** (API de Meta, plantillas aprobadas). Hoy la confirmación se ve en "Mis citas".
- **Panel de administración** con reportes y auditoría. Hoy se gestiona desde el panel de Supabase.
- **CAPTCHA** (Cloudflare Turnstile) en el registro, MFA para el personal y pruebas de carga y de penetración antes del lanzamiento.
- **Datos que debe confirmar el salón**: número de WhatsApp, horario real, precios, logo en alta resolución sin gorro navideño, fotos reales y dominio.
