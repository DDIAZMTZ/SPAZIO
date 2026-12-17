# Spazio Beauty & Nails

Sitio web y sistema de reservas de Spazio Beauty & Nails (Los Corales, Valledupar).
HTML, CSS y JavaScript sin framework en **Vercel**, y **Supabase** como backend (Postgres, Auth, RLS y Realtime).

## Qué incluye

**Sitio público**

| Ruta | Contenido |
| --- | --- |
| `/` | Portada, quiénes somos, reserva en 4 pasos, servicios, nuestro trabajo, ubicación y horarios |
| `/servicios` | Catálogo por categoría (cabello, uñas, belleza), leído de la base de datos |
| Presentación | Cada vez que se abre o se actualiza la web (no al pasar de una página a otra con sus enlaces), el logo aparece en el centro y vuela a su lugar en el encabezado. Con el logo navideño de siempre, el gorro le cae desde arriba (`img/intro/logo-sin-gorro.webp` y `img/intro/gorro.webp` salen de ese logo: si se cambia el archivo del logo de siempre, hay que rehacerlas). Con un logo subido desde el panel, la entrada es otra: aro dorado, el logo se abre y un destello. Tocar la pantalla la salta; si el dispositivo pide reducir el movimiento sale una versión suave, con fundidos y sin vuelo (`js/intro.js`) |
| `/nosotros` | Historia, dirección, horarios, WhatsApp e Instagram |
| `/reservar` | Galería, reserva en línea y preguntas frecuentes |
| `/ingresar` | Respaldo sin JavaScript. En el sitio, el botón **Ingresar** abre una ventana flotante: se elige **Mis reservas** (clientes) o el rol del equipo, y ahí mismo aparece el inicio de sesión |
| `/privacidad` | Política de tratamiento de datos (Ley 1581 de 2012) |

**Reserva sin cuenta.** Cualquier botón *Reservar* abre una ventana flotante paso a paso:
**Servicio → Fecha y hora → Tus datos (nombre, celular y dirección) → Confirmar → Código de reserva**.
Solo muestra horarios realmente libres, la reserva entra como *pendiente* y el cliente recibe un código de 6 caracteres
y puede agregar la cita a su calendario. Desde `/servicios`, el botón de cada servicio abre la ventana con ese servicio ya elegido.

**Mis reservas sin contraseña.** En `/ingresar` (botón *Ingresar* del encabezado) el cliente escribe el nombre y el celular con los que reservó
y ve sus citas próximas y anteriores. Puede **reagendar** (elige otro día y hora libres) o **cancelar** hasta `cancel_hours` horas antes
(4 por defecto); después, el sitio le ofrece escribir por WhatsApp. El nombre se compara sin tildes ni mayúsculas y el celular en cualquier formato.
Una cita reagendada vuelve a *pendiente* para que el salón la confirme. Hay un límite de intentos fallidos por conexión y por celular.

**Roles (según el documento de arquitectura)**

| Rol | Entra por | Puede |
| --- | --- | --- |
| Cliente | `/ingresar` → Mis reservas (nombre + celular) | Reservar, ver, reagendar y cancelar sus propias citas |
| Profesional | `/admin` con correo y contraseña | Ver su agenda y sus citas, marcar atendida o no asistió, ajustar su horario y bloquear su tiempo |
| Recepción | `/admin` | Agenda, reservas y clientes: crear, confirmar, mover y cancelar citas, y bloquear horarios |
| Administración | `/admin` | Todo lo anterior, más servicios y precios, equipo, horario del salón, usuarios, reportes y auditoría |

**Panel del salón: `/admin`**

| Sección | Qué hace | Quién |
| --- | --- | --- |
| Resumen | Citas de hoy, reservas por confirmar (confirmar con un clic y avisar por WhatsApp), próximos 7 días e ingresos estimados (estos solo administración) | Todos |
| Agenda | Día por profesional sobre una línea de tiempo, bloqueos y línea de la hora actual. Crear citas por teléfono | Todos (el profesional ve solo la suya) |
| Reservas | Por confirmar, próximas e historial, **agrupadas por día**: los días en horizontal con cuántas reservas hay y cuántas faltan por confirmar, y debajo las citas de cada día con su desglose por estado. Búsqueda, filtros, confirmar, atendida, no asistió, cancelar, reprogramar y exportar a CSV | Todos |
| Ingresos | Previsto, atendido, por atender y perdido de la semana, el mes, el mes anterior, los próximos 30 días o un rango; los días en horizontal con su ingreso, y desglose por profesional y por servicio | Administración |
| Clientes | Lista con número de citas, última visita y próxima cita. WhatsApp, editar, agendar y exportar | Administración y recepción |
| Horarios y cierres | Horario del salón, festivos, vacaciones y bloqueos de agenda. El profesional ve **Mi horario**: su horario semanal y sus bloqueos | Horario del salón: administración. Bloqueos: recepción. Lo suyo: profesional |
| Servicios y precios | Crear y editar servicios, precios y duración, y ocultarlos de la web | Administración |
| Promociones | Franja de temporada en el inicio de la web: título, texto, sello ("20%", "2x1"), foto, botón (reservar un servicio ya elegido, ver servicios o WhatsApp) y fechas de inicio y fin. Se pausa con un interruptor y se quita sola al terminar | Administración |
| Logo | Cambiar el logo del salón con vista previa (encabezado, pie, ventana de reservas y pestaña), elegir si se ve completo o llena el círculo y el fondo. Se aplica en toda la web, las ventanas y el panel; "Volver al original" restaura el de siempre | Administración |
| Galería | Subir fotos de trabajos reales a la sección "Nuestro trabajo" (`/reservar#galeria`): etiqueta, descripción, orden, ocultar y borrar. Las fotos se reducen y se convierten a WebP en el navegador, sin datos EXIF (ubicación GPS, cámara) | Administración |
| Equipo | Profesionales, servicios que atiende cada uno y su horario semanal | Administración |
| Usuarios | Crear cuentas del equipo con contraseña, cambiar rol, vincular la ficha del profesional, desactivar y asignar contraseña nueva | Administración |
| Reportes | Por periodo: citas, atendidas, ingresos, ocupación del equipo, clientes nuevos, cancelaciones, citas por día, por profesional y por servicio. **Informe en Excel** (diario, semanal, quincenal o mensual) con el logo, comparación con el periodo anterior, gráficos y el detalle de cada cita; y un **comparativo de todos los meses** (hasta 24) con la diferencia y el porcentaje de subida o bajada de los ingresos y gráficos. El Excel se arma en el navegador, sin librerías externas (`js/admin/xlsx.js` y `js/admin/informe.js`) | Administración |
| Auditoría | Quién hizo qué y cuándo: reservas, cambios de estado, reagendamientos del cliente, precios, usuarios | Administración |

Las reservas nuevas llegan **en vivo** al panel: suena una **alarma fuerte** que se repite cada 4 segundos (hasta minuto y medio)
hasta que alguien toca "Entendido" o "Ver reserva", el celular vibra, aparece una tarjeta grande con la reserva encima de todo
y llega un aviso del sistema si el panel está en otra pestaña o en otra app (por el service worker `admin-sw.js`, necesario en Android).
Si la conexión en vivo se cae, el panel revisa cada 45 segundos.

La campana de la barra abre los **avisos de este equipo**: volumen (fuerte, normal o sin sonido), repetir o no, notificaciones del
sistema, mantener la pantalla encendida (para el celular o la tablet de recepción) e instalar el panel como app. Los navegadores no
dejan sonar nada hasta el primer toque: mientras tanto el panel muestra "Toca aquí para activar el sonido de las reservas".
La alarma solo suena con el panel abierto; con el celular bloqueado o el panel cerrado no puede sonar.

En celular y tablet el panel se usa **como una app**: barra superior oscura, barra inferior con Inicio, Agenda, Reservas y la sección
del día a día de cada rol, "Más" con el resto en una hoja que sube desde abajo, y la acción principal como botón flotante. Se instala
en la pantalla de inicio con `admin.webmanifest` (abre a pantalla completa en /admin).

## Puesta en marcha

> **En producción:** https://spazio-phi.vercel.app (proyecto `spazio` del equipo SPAZIO en Vercel). Cada push a `main` se despliega solo.
>
> **Supabase:** proyecto `spazio` (ref. `ttnnvcxtahrwjlglnteb`, región São Paulo), con `js/config.js` conectado. La contraseña de la base de datos está en `.env.supabase`, que git ignora y no se sube.

### 1. Base de datos

En **SQL Editor** ejecuta en orden los archivos de `supabase/migrations/` (con Supabase CLI: `supabase link` y `supabase db push`).
La migración `…06_reservas_sin_cuenta.sql` cambia al modelo de reservas sin cuenta: crea `customers` y `professionals`,
recrea `appointments` y deja creado el profesional "Equipo Spazio", que atiende todos los servicios en el horario del salón.
La migración `…07_clientes_roles_reportes.sql` agrega Mis reservas (consultar, reagendar y cancelar con nombre y celular),
que el profesional maneje su horario y sus bloqueos, y las funciones de usuarios y reportes de la administración.
La migración `…08_galeria_promociones.sql` crea `gallery_photos` y `promotions`, las funciones públicas `public_gallery` y
`public_promotions`, y el bucket público `web` de Storage (máximo 3 MB por archivo, solo WebP o JPEG) con sus permisos: solo la
administración sube, cambia o borra archivos.
La migración `…09_logo.sql` agrega el logo administrable: la columna `salons.logo_path`, la carpeta `marca/` del bucket (WebP o PNG),
`cambiar_logo` (solo administración; comprueba que el archivo exista y deja el cambio en auditoría) y la función pública `public_marca`.

**Edge Function `usuarios-equipo`** (`supabase/functions/usuarios-equipo/index.ts`): crea cuentas del equipo y asigna contraseñas desde la sección
*Usuarios*. Es la única pieza que usa la clave de servicio, y solo responde a una sesión activa con rol de administración.
Se despliega con `supabase functions deploy usuarios-equipo --no-verify-jwt` (la función comprueba la sesión por su cuenta).
Si cambias de dominio, agrégalo a `ORIGENES` en ese archivo.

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

3. Entra en `/admin` con ese correo y contraseña. **El resto del equipo se crea desde la sección Usuarios del panel**, sin tocar SQL.

Como los clientes ya no crean cuenta, conviene desactivar los registros públicos en
**Authentication → Sign In / Providers → Allow new users to sign up**. El personal se crea siempre desde *Add user*.

**Profesional con acceso a su agenda.** Crea su ficha en *Equipo* y luego su cuenta en *Usuarios* con el rol Profesional,
eligiendo esa ficha. Así ve solo su agenda y puede ajustar su horario.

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

- **Fotos de servicios** (`portada-peinado`, `servicio-cabello`, `servicio-unas`, `servicio-esmalte`, `servicio-facial`, `servicio-secado`): fotos de referencia de [Pexels](https://www.pexels.com/license/) (uso comercial gratuito, sin atribución obligatoria). No muestran el salón ni a su equipo.
- **Fotos del salón** (`salon-interior`, `salon-panoramica` y la galería de `/reservar`): salen del documento de arquitectura.
- **Galería administrable**: las fotos que se suben en *Panel → Galería* aparecen primero en `/reservar#galeria`. Mientras haya menos de 6 visibles, la web completa la galería con las fotos del salón de arriba. Las fotos que suba el salón deben ser propias o tener permiso de quien aparece en ellas.

Para usar fotos propias, reemplaza cada archivo por otro **con el mismo nombre** en WebP (unos 1000 px de ancho para la portada y 800 px para el resto):

```bash
magick foto.jpg -resize 1000x -quality 80 img/portada-peinado.webp
```

## Seguridad aplicada

- **RLS en todas las tablas.** El rol se lee de `profiles` y nunca de `user_metadata`. Un registro público nunca obtiene rol de personal.
- **Los visitantes no leen ni escriben tablas**: solo llaman a `public_catalog`, `public_salon_info`, `public_availability`, `public_book`, `public_my_appointments`, `public_reschedule`, `public_cancel`, `public_gallery` y `public_promotions`, que validan todo en el servidor.
- **Fotos de la web** (bucket `web`): cualquiera ve una foto por su dirección, pero nadie lista el bucket; solo la administración sube, cambia o borra archivos, y solo con nombres `galeria/<uuid>.webp` o `promociones/<uuid>.webp`.
- **Mis reservas**: hace falta el nombre y el celular con los que se reservó; si no coinciden, la respuesta es una lista vacía (no revela si el número existe). Máximo 10 búsquedas fallidas por hora por conexión y 30 por celular.
- **Anti-abuso en la reserva pública**: máximo 3 reservas activas por celular (sin importar el formato del número) y 6 reservas por hora desde la misma conexión. La IP se guarda solo como hash.
- **Sin doble reserva**: una restricción `exclude using gist` impide que dos citas activas del mismo profesional se crucen, aunque lleguen al mismo tiempo.
- **Permisos por rol** en el panel y en la base de datos: la recepción no cambia precios, equipo ni usuarios; el profesional ve solo su agenda, no ve precios y solo edita su propio horario y sus bloqueos. Nadie se puede quitar a sí mismo el acceso de administración.
- **La clave de servicio no sale del servidor**: solo la usa la Edge Function `usuarios-equipo`, que verifica la sesión y el rol antes de actuar.
- **Auditoría** (`audit_log`) de reservas, cambios de estado, reprogramaciones, cancelaciones del cliente, usuarios, profesionales, cierres, precios, horarios, galería y promociones. Visible en el panel solo para la administración.
- **Cabeceras en `vercel.json`**: CSP estricta (sin scripts ni estilos en línea; imágenes solo del propio dominio y del Storage de Supabase), HSTS, `nosniff`, `frame-ancestors 'none'`; `/admin` con `noindex` y sin caché.
- **`supabase-js` servido desde el propio dominio** (`vendor/supabase.js`, versión 2.120.1), sin CDN externa.
- **Sin `innerHTML` con datos de usuario**: todo se pinta con `textContent` (`js/lib/dom.js`).

## Pruebas

```bash
npm install
npm test
```

Aplica las migraciones en un Postgres embebido (PGlite) que emula Supabase y verifica 117 reglas: reserva sin cuenta y sus validaciones, que una hora ocupada nunca aparezca libre (citas que se cruzan, servicios largos, todo el equipo ocupado, cierres y bloqueos, cancelar y reprogramar, hora de cierre y anticipación mínima), Mis reservas (nombre y celular, reagendar, cancelar, plazo y límite de intentos), permisos del profesional sobre su horario, usuarios y reportes solo para administración, galería y promociones (el visitante ve solo lo visible y vigente; nadie más que la administración sube o borra fotos), el logo (solo la administración lo cambia y solo con archivos de `marca/`),
límites por celular y por conexión, que los visitantes no lean clientes ni citas, permisos de recepción y administración,
reprogramación, reparto de una misma hora entre profesionales, la restricción contra citas cruzadas y que toda tabla tenga RLS.

Para ver el sitio localmente: `npm run dev` y abre `http://localhost:3000`.

## Pendiente

- **Confirmaciones automáticas por WhatsApp** (API de Meta, plantillas aprobadas). Hoy el panel abre WhatsApp con el mensaje listo.
- **CAPTCHA** (Cloudflare Turnstile) en la reserva pública y MFA para el personal.
- **Datos que debe confirmar el salón**: número de WhatsApp, horario real, precios, logo en alta resolución (el actual es de 150 px y con gorro navideño; el sitio lo muestra grande en la portada, conviene uno de al menos 600 px), fotos reales y dominio.
