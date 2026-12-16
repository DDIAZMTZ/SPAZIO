# Spazio Beauty & Nails

Sitio web y sistema de reservas de Spazio Beauty & Nails (Los Corales, Valledupar).
HTML, CSS y JavaScript sin framework en **Vercel**, y **Supabase** como backend (Postgres, Auth, RLS y Realtime).

## Qué incluye

**Sitio público**

| Ruta | Contenido |
| --- | --- |
| `/` | Portada, quiénes somos, reserva en 4 pasos, servicios, nuestro trabajo, ubicación y horarios |
| `/servicios` | Catálogo por categoría (cabello, uñas, belleza), leído de la base de datos |
| `/nosotros` | Historia, dirección, horarios, WhatsApp e Instagram |
| `/reservar` | Galería, reserva en línea y preguntas frecuentes |
| `/privacidad` | Política de tratamiento de datos (Ley 1581 de 2012) |

**Reserva sin cuenta.** Cualquier botón *Reservar* abre una ventana flotante paso a paso:
**Servicio → Fecha y hora → Tus datos (nombre, celular y dirección) → Confirmar → Código de reserva**.
Solo muestra horarios realmente libres, la reserva entra como *pendiente* y el cliente recibe un código de 6 caracteres
y puede agregar la cita a su calendario. Desde `/servicios`, el botón de cada servicio abre la ventana con ese servicio ya elegido.

**Panel del salón: `/admin`** (enlace "Acceso del personal" en el pie de página)

| Sección | Qué hace | Quién |
| --- | --- | --- |
| Resumen | Citas de hoy, reservas por confirmar (confirmar con un clic y avisar por WhatsApp), próximos 7 días e ingresos estimados | Todos |
| Agenda | Día por profesional sobre una línea de tiempo, bloqueos y línea de la hora actual. Crear citas por teléfono | Todos (el profesional ve solo la suya) |
| Reservas | Por confirmar, próximas e historial. Búsqueda, filtros, confirmar, atendida, no asistió, cancelar, reprogramar y exportar a CSV | Todos |
| Clientes | Lista con número de citas, última visita y próxima cita. WhatsApp, editar, agendar y exportar | Administración y recepción |
| Servicios | Crear y editar servicios, precios y duración, y ocultarlos de la web | Edita solo administración |
| Equipo | Profesionales, servicios que atiende cada uno y su horario semanal (no necesitan cuenta) | Edita solo administración |
| Horarios y cierres | Horario del salón, festivos, vacaciones y bloqueos de agenda | Horario: administración. Bloqueos: también recepción |

Las reservas nuevas llegan **en vivo** al panel, con sonido, aviso en pantalla y aviso del navegador aunque la pestaña esté en segundo plano.
Si la conexión en vivo se cae, el panel revisa cada 45 segundos.

## Puesta en marcha

> **En producción:** https://spazio-phi.vercel.app (proyecto `spazio` del equipo SPAZIO en Vercel). Cada push a `main` se despliega solo.
>
> **Supabase:** proyecto `spazio` (ref. `ttnnvcxtahrwjlglnteb`, región São Paulo), con `js/config.js` conectado. La contraseña de la base de datos está en `.env.supabase`, que git ignora y no se sube.

### 1. Base de datos

En **SQL Editor** ejecuta en orden los archivos de `supabase/migrations/` (con Supabase CLI: `supabase link` y `supabase db push`).
La migración `…06_reservas_sin_cuenta.sql` cambia al modelo de reservas sin cuenta: crea `customers` y `professionals`,
recrea `appointments` y deja creado el profesional "Equipo Spazio", que atiende todos los servicios en el horario del salón.

**Authentication → URL Configuration**: *Site URL* con el dominio de Vercel, y en *Redirect URLs* el dominio y `…/admin`
(para el enlace de "¿Olvidaste tu contraseña?").

### 2. Cuenta de la administración

1. **Authentication → Users → Add user → Create new user**: correo y contraseña de la dueña, con *Auto Confirm User* marcado.
2. En **SQL Editor**:

   ```sql
   select asignar_rol('duena@correo.com', 'admin');
   -- Nombre con el que saluda el panel:
   update profiles set full_name = 'Nombre Apellido'
    where id = (select id from auth.users where email = 'duena@correo.com');
   -- Recepción:
   select asignar_rol('recepcion@correo.com', 'reception');
   ```

3. Entra en `/admin` con ese correo y contraseña.

Como los clientes ya no crean cuenta, conviene desactivar los registros públicos en
**Authentication → Sign In / Providers → Allow new users to sign up**. El personal se crea siempre desde *Add user*.

**Profesional con acceso a su agenda (opcional).** Créale un usuario con *Add user* y enlázalo a su ficha del equipo:

```sql
select asignar_rol('sofia@correo.com', 'professional');
update professionals set profile_id = (select id from auth.users where email = 'sofia@correo.com')
 where full_name = 'Sofía';
```

### 3. Configuración del sitio

`js/config.js`:

```js
supabaseUrl: 'https://TU-PROYECTO.supabase.co',
supabaseAnonKey: 'clave publishable/anon',
whatsapp: '57300XXXXXXX', // activa los botones de WhatsApp del sitio y de la confirmación
```

La clave pública es pública por diseño: la seguridad está en RLS y en las funciones de la base de datos. **Nunca** pongas aquí la clave `service_role`.

Reglas del negocio en la tabla `salons`: `min_notice_min` (anticipación mínima para reservar en la web, por defecto 60 minutos)
y `max_active_appointments` (reservas activas por celular, por defecto 3).

### 4. Fotos

Las fotos de `img/` son provisionales: salen de la maqueta del documento de arquitectura. Para cambiarlas por las del Instagram del salón, reemplaza cada archivo por otro **con el mismo nombre** en formato WebP (unos 800 px de ancho):

```bash
magick foto.jpg -resize 800x800^ -quality 82 img/unas-manicure.webp
```

## Seguridad aplicada

- **RLS en todas las tablas.** El rol se lee de `profiles` y nunca de `user_metadata`. Un registro público nunca obtiene rol de personal.
- **Los visitantes no leen ni escriben tablas**: solo llaman a `public_catalog`, `public_salon_info`, `public_availability` y `public_book`, que validan todo en el servidor.
- **Anti-abuso en la reserva pública**: máximo 3 reservas activas por celular (sin importar el formato del número) y 6 reservas por hora desde la misma conexión. La IP se guarda solo como hash.
- **Sin doble reserva**: una restricción `exclude using gist` impide que dos citas activas del mismo profesional se crucen, aunque lleguen al mismo tiempo.
- **Permisos por rol** en el panel: la recepción no cambia precios ni equipo; el profesional ve solo su agenda y no ve precios.
- **Auditoría** (`audit_log`) de reservas, cambios de estado, reprogramaciones, profesionales, cierres, precios y horarios.
- **Cabeceras en `vercel.json`**: CSP estricta (sin scripts ni estilos en línea), HSTS, `nosniff`, `frame-ancestors 'none'`; `/admin` con `noindex` y sin caché.
- **`supabase-js` servido desde el propio dominio** (`vendor/supabase.js`, versión 2.120.1), sin CDN externa.
- **Sin `innerHTML` con datos de usuario**: todo se pinta con `textContent` (`js/lib/dom.js`).

## Pruebas

```bash
npm install
npm test
```

Aplica las migraciones en un Postgres embebido (PGlite) que emula Supabase y verifica 45 reglas: reserva sin cuenta y sus validaciones,
límites por celular y por conexión, que los visitantes no lean clientes ni citas, permisos de recepción y administración,
reprogramación, reparto de una misma hora entre profesionales, la restricción contra citas cruzadas y que toda tabla tenga RLS.

Para ver el sitio localmente: `npm run dev` y abre `http://localhost:3000`.

## Pendiente

- **Confirmaciones automáticas por WhatsApp** (API de Meta, plantillas aprobadas). Hoy el panel abre WhatsApp con el mensaje listo.
- **CAPTCHA** (Cloudflare Turnstile) en la reserva pública y MFA para el personal.
- **Datos que debe confirmar el salón**: número de WhatsApp, horario real, precios, logo en alta resolución sin gorro navideño, fotos reales y dominio.
