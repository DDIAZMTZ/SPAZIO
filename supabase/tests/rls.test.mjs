// Pruebas de seguridad y reservas: aplica las migraciones en PGlite (Postgres embebido) emulando Supabase.
// Uso: npm test
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2] || fileURLToPath(new URL('../migrations/', import.meta.url));
const db = new PGlite({ extensions: { btree_gist } });

let ok = 0;
let fail = 0;
const check = (cond, msg) => {
  if (cond) { ok++; console.log('  ✔', msg); } else { fail++; console.log('  ✘', msg); }
};
async function expectError(sql, params, contains, msg) {
  try {
    await db.query(sql, params);
    check(false, `${msg} (no falló)`);
  } catch (e) {
    check(String(e.message).includes(contains), `${msg} → ${e.message}`);
  }
}

// ---- Emulación mínima de Supabase ----
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb default '{}', last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant select, insert, update, delete on storage.objects to anon, authenticated;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);
for (const f of readdirSync(dir).sort()) {
  await db.exec(readFileSync(join(dir, f), 'utf8'));
  console.log('migración aplicada:', f);
}

const as = async (uid, ip) => {
  await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}';
    set request.headers = '${JSON.stringify(ip ? { 'x-forwarded-for': ip } : {})}';
    set role ${uid ? 'authenticated' : 'anon'};`);
};
const asAdminDb = () => db.exec(`reset role; set request.jwt.claim.sub = ''; set request.headers = '{}';`);
const mkUser = async (email, name) =>
  (await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, { full_name: name, role: 'admin' }])).rows[0].id;

// Personal del panel
const admin = await mkUser('duena@x.co', 'Dueña');
const recep = await mkUser('recep@x.co', 'Recepción');
const curioso = await mkUser('curioso@x.co', 'Curioso');
await db.exec(`select asignar_rol('duena@x.co', 'admin'); select asignar_rol('recep@x.co', 'reception');`);

const q1 = async (sql, p) => (await db.query(sql, p)).rows[0];
const lunes = (await q1(`select ((now() at time zone 'America/Bogota')::date + ((8 - extract(isodow from now() at time zone 'America/Bogota')::int) % 7) + 7)::text as d`)).d;
const domingo = (await q1(`select ($1::date - 1)::text as d`, [lunes])).d;
const manicure = (await q1(`select id from services where name = 'Manicure tradicional'`)).id;
const equipo = (await q1(`select id from professionals where full_name = 'Equipo Spazio'`)).id;

console.log('\nConfiguración inicial');
check((await db.query(`select * from professional_services where professional_id = $1`, [equipo])).rows.length === 10, 'el profesional inicial atiende los 10 servicios');
check((await db.query(`select * from professional_schedules where professional_id = $1`, [equipo])).rows.length === 6, 'con el horario del salón (6 días)');
const u = (await q1(`select role from profiles where id = $1`, [curioso])).role;
check(u === 'client', 'un registro público no obtiene rol de personal (role en metadata ignorado)');

console.log('\nVisitante sin cuenta');
await as(null, '1.1.1.1');
check((await db.query(`select * from public_catalog('spazio')`)).rows.length === 10, 've el catálogo');
check((await db.query(`select * from public_salon_info('spazio')`)).rows.length === 6, 've los días de atención');
const libres = (await db.query(`select s from public_availability($1, $2::date) s`, [manicure, lunes])).rows.map((r) => r.s);
check(libres.length > 0, `ve ${libres.length} horas libres el ${lunes}`);
check((await db.query(`select s from public_availability($1, $2::date) s`, [manicure, domingo])).rows.length === 0, 'domingo sin horas (cerrado)');
const datos = ['Ana Pérez', '300 111 2233', 'Calle 5 #10-20, Los Corales'];
const r1 = await q1(`select * from public_book($1, $2, $3, $4, $5, 'Uñas cortas', true)`, [manicure, libres[0], ...datos]);
check(r1 && r1.code.length === 6 && r1.status === 'pending', `reserva sin cuenta → código ${r1?.code}, estado ${r1?.status}`);
check(r1.professional_name === 'Equipo Spazio', 'se asigna un profesional automáticamente');
const libres2 = (await db.query(`select s from public_availability($1, $2::date) s`, [manicure, lunes])).rows.map((r) => +r.s);
check(!libres2.includes(+libres[0]), 'la hora reservada desaparece de las libres');
await expectError(`select * from public_book($1, $2, 'Beto', '3009998877', 'Carrera 1 # 2-3', null, true)`, [manicure, libres[0]], 'horario_ocupado', 'nadie más puede tomar esa hora');
await expectError(`select * from public_book($1, $2, 'Beto', '3009998877', 'Carrera 1 # 2-3', null, false)`, [manicure, libres[4]], 'privacidad_requerida', 'exige aceptar la política de datos');
await expectError(`select * from public_book($1, $2, 'B', '3009998877', 'Carrera 1 # 2-3', null, true)`, [manicure, libres[4]], 'nombre_invalido', 'valida el nombre');
await expectError(`select * from public_book($1, $2, 'Beto', '12', 'Carrera 1 # 2-3', null, true)`, [manicure, libres[4]], 'telefono_invalido', 'valida el teléfono');
await expectError(`select * from public_book($1, $2, 'Beto', '3009998877', 'x', null, true)`, [manicure, libres[4]], 'direccion_invalida', 'valida la dirección');
await expectError(`select * from public_book($1, now() + interval '10 minutes', 'Beto', '3009998877', 'Carrera 1 # 2-3', null, true)`, [manicure], 'horario_ocupado', 'no reserva sin la anticipación mínima');
await expectError(`select * from public_book($1, $2::timestamptz + interval '7 minutes', 'Beto', '3009998877', 'Carrera 1 # 2-3', null, true)`, [manicure, libres[4]], 'horario_ocupado', 'no reserva fuera de la grilla de horarios');
await expectError(`select * from customers`, [], 'permission denied', 'no lee clientes');
await expectError(`select * from appointments`, [], 'permission denied', 'no lee citas');
await expectError(`select * from staff_agenda(now(), now() + interval '1 day')`, [], 'permission denied', 'no usa la API del panel');
await expectError(`select crear_cita(null, null, null, null, null, 'pending', 'web', null, null, interval '0')`, [], 'permission denied', 'no llama funciones internas');

console.log('\nLímites contra abuso');
await as(null, '2.2.2.2');
await q1(`select * from public_book($1, $2, 'Ana Pérez', '+573001112233', 'Calle 5 #10-20', null, true)`, [manicure, libres[8]]);
await q1(`select * from public_book($1, $2, 'Ana Pérez', '3001112233', 'Calle 5 #10-20', null, true)`, [manicure, libres[12]]);
await expectError(`select * from public_book($1, $2, 'Ana Pérez', '57 300 111 2233', 'Calle 5 #10-20', null, true)`, [manicure, libres[16]], 'limite_citas', 'máximo 3 citas activas por teléfono (mismo número en otro formato)');
await as(null, '3.3.3.3');
for (let i = 0; i < 6; i++) await q1(`select * from public_book($1, $2, 'Cliente', $3, 'Calle 9 #9-9', null, true)`, [manicure, libres[20 + i * 3], `30020000${10 + i}`]);
await expectError(`select * from public_book($1, $2, 'Cliente', '3002000099', 'Calle 9 #9-9', null, true)`, [manicure, libres[40]], 'demasiados_intentos', 'máximo 6 reservas por hora desde la misma conexión');

console.log('\nCuenta sin rol de personal');
await as(curioso);
check((await db.query(`select * from appointments`)).rows.length === 0, 'no ve citas');
check((await db.query(`select * from customers`)).rows.length === 0, 'no ve clientes');
await expectError(`select * from staff_agenda(now(), now() + interval '1 day')`, [], 'no_autorizado', 'no ve la agenda');
await expectError(`update profiles set role = 'admin' where id = $1`, [curioso], 'permission denied', 'no puede volverse admin');

console.log('\nRecepción');
await as(recep);
const ag = (await db.query(`select * from staff_agenda(now(), now() + interval '20 days')`)).rows;
check(ag.length === 9, `ve las ${ag.length} reservas con datos del cliente`);
const cita = ag.find((a) => a.code === r1.code);
check(cita.customer_name === 'Ana Pérez' && cita.customer_phone === '+573001112233' && cita.customer_address.startsWith('Calle 5'), 'nombre, teléfono normalizado y dirección');
await db.query(`select set_appointment_status($1, 'confirmed')`, [cita.id]);
check((await q1(`select status from appointments where id = $1`, [cita.id])).status === 'confirmed', 'confirma una reserva');
const nueva = libres2.length ? (await db.query(`select s from staff_availability($1, $2::date) s`, [manicure, lunes])).rows.map((r) => r.s) : [];
await db.query(`select staff_reschedule($1, $2)`, [cita.id, nueva[nueva.length - 1]]);
const movida = await q1(`select starts_at, status from appointments where id = $1`, [cita.id]);
check(+movida.starts_at === +nueva[nueva.length - 1] && movida.status === 'confirmed', 'reprograma conservando el estado');
const idTel = (await q1(`select staff_create_appointment($1, $2, null, 'Carla Ruiz', '3015556677', null, 'Llamó por teléfono') as id`, [manicure, nueva[0]])).id;
check((await q1(`select status, source from appointments where id = $1`, [idTel])).source === 'salon', 'crea una cita por teléfono (confirmada, origen salón)');
check((await db.query(`select * from staff_customers()`)).rows.length === 8, 've la lista de clientes');
const upd = await db.query(`update services set price_cop = 1`);
check(upd.affectedRows === 0, 'no cambia precios');
const updPro = await db.query(`update professionals set full_name = 'Hack'`);
check(updPro.affectedRows === 0, 'no edita profesionales');
await db.query(`insert into time_off (salon_id, during, reason) select salon_id, tstzrange($1::timestamptz, $1::timestamptz + interval '1 hour'), 'Reunión' from professionals limit 1`, [nueva[2]]);
check(true, 'crea un bloqueo de agenda');
await expectError(`insert into appointments (salon_id, customer_id, professional_id, service_id, starts_at, ends_at, price_cop) select salon_id, customer_id, professional_id, service_id, starts_at, ends_at, 0 from appointments limit 1`, [], 'permission denied', 'no inserta citas directo');

console.log('\nAdministrador');
await as(admin);
await db.query(`update services set price_cop = 45000 where id = $1`, [manicure]);
check((await q1(`select price_cop from services where id = $1`, [manicure])).price_cop === 45000, 'cambia precios');
const sofia = (await q1(`insert into professionals (salon_id, full_name) select salon_id, 'Sofía' from professionals limit 1 returning id`)).id;
await db.query(`insert into professional_services values ($1, $2)`, [sofia, manicure]);
await db.query(`insert into professional_schedules (professional_id, weekday, starts, ends) values ($1, 1, '08:00', '12:00')`, [sofia]);
check(true, 'crea profesional, le asigna servicio y horario');
await db.query(`update salon_hours set closes = '18:00' where weekday = 6`);
check((await q1(`select closes from salon_hours where weekday = 6`)).closes === '18:00:00', 'edita el horario del salón');
check((await db.query(`select * from audit_log`)).rows.length > 0, 've la auditoría');

console.log('\nConcurrencia: dos reservas a la misma hora con dos profesionales');
await as(null, '4.4.4.4');
const hora = (await db.query(`select s from public_availability($1, $2::date, $3) s`, [manicure, lunes, sofia])).rows[0].s;
const a = await q1(`select * from public_book($1, $2, 'Uno', '3101111111', 'Calle 1 # 1-1', null, true)`, [manicure, hora]);
const b = await q1(`select * from public_book($1, $2, 'Dos', '3102222222', 'Calle 2 # 2-2', null, true)`, [manicure, hora]);
check(a.professional_name !== b.professional_name, `misma hora repartida: ${a.professional_name} y ${b.professional_name}`);
await expectError(`select * from public_book($1, $2, 'Tres', '3103333333', 'Calle 3 # 3-3', null, true)`, [manicure, hora], 'horario_ocupado', 'tercera reserva a esa hora: sin cupo');

console.log('\nMis reservas sin cuenta (nombre + celular)');
await as(null, '5.5.5.5');
const mias = (await db.query(`select * from public_my_appointments('ana', '300 111 2233')`)).rows;
check(mias.length === 3 && mias.every((m) => m.can_change), `Ana ve sus ${mias.length} reservas con el primer nombre y el celular`);
check((await db.query(`select * from public_my_appointments('Ána María', '+57 300 111 2233')`)).rows.length === 3, 'acepta tildes, segundo nombre y otro formato del número');
check((await db.query(`select * from public_my_appointments('Beto', '3001112233')`)).rows.length === 0, 'con otro nombre no ve nada');
check((await db.query(`select * from public_my_appointments('Ana', '3009999999')`)).rows.length === 0, 'con otro celular no ve nada');
await expectError(`select public_cancel('ZZZZZZ', 'Ana', '3001112233')`, [], 'cita_invalida', 'no cancela con un código ajeno o falso');
await expectError(`select public_cancel($1, 'Beto', '3001112233')`, [r1.code], 'cita_invalida', 'no cancela con el código correcto pero otro nombre');
const nuevaHora = (await db.query(`select s from public_availability($1, $2::date) s`, [manicure, lunes])).rows.map((r) => r.s).at(-1);
const rr = await q1(`select * from public_reschedule($1, 'Ana', '3001112233', $2)`, [r1.code, nuevaHora]);
check(rr && +rr.starts_at === +nuevaHora && rr.status === 'pending', 'reagenda su cita: nueva hora y queda por confirmar');
const otra = mias.find((m) => m.code !== r1.code);
await db.query(`select public_cancel($1, 'ana', '3001112233')`, [otra.code]);
await expectError(`select public_cancel($1, 'ana', '3001112233')`, [otra.code], 'estado_invalido', 'cancela su cita (y no dos veces)');
await asAdminDb();
const tercera = mias.find((m) => m.code !== r1.code && m.code !== otra.code);
await db.query(`update appointments set starts_at = now() + interval '2 hours', ends_at = now() + interval '165 minutes' where code = $1`, [tercera.code]);
await as(null, '5.5.5.5');
await expectError(`select public_cancel($1, 'Ana', '3001112233')`, [tercera.code], 'fuera_de_plazo', 'no cancela a menos de 4 horas de la cita');
await expectError(`select * from customer_lookups`, [], 'permission denied', 'no lee el registro de consultas');
await as(null, '6.6.6.6');
for (let i = 0; i < 10; i++) await db.query(`select * from public_my_appointments('Intruso', '30055500${10 + i}')`);
await expectError(`select * from public_my_appointments('Ana', '3001112233')`, [], 'demasiados_intentos', 'bloquea tras 10 consultas fallidas por hora desde la misma conexión');

console.log('\nProfesional con cuenta');
await asAdminDb();
const proUid = await mkUser('sofia@x.co', 'Sofía');
await db.exec(`select asignar_rol('sofia@x.co', 'professional');`);
await db.query(`update professionals set profile_id = $1 where id = $2`, [proUid, sofia]);
await as(proUid);
const agPro = (await db.query(`select * from staff_agenda(now() - interval '1 day', now() + interval '30 days')`)).rows;
check(agPro.length > 0 && agPro.every((c) => c.professional_id === sofia && c.price_cop === null), `ve solo su agenda (${agPro.length}) y sin precios`);
await db.query(`insert into time_off (salon_id, professional_id, during, reason) select salon_id, id, tstzrange(now() + interval '20 days', now() + interval '20 days 2 hours'), 'Cita médica' from professionals where id = $1`, [sofia]);
check(true, 'bloquea su propio tiempo');
await expectError(`insert into time_off (salon_id, professional_id, during) select salon_id, id, tstzrange(now() + interval '21 days', now() + interval '21 days 1 hour') from professionals where id = $1`, [equipo], 'row-level security', 'no bloquea el tiempo de otro profesional');
await db.query(`update professional_schedules set ends = '13:00' where professional_id = $1 and weekday = 1`, [sofia]);
check((await q1(`select ends from professional_schedules where professional_id = $1 and weekday = 1`, [sofia])).ends === '13:00:00', 'ajusta su horario individual');
const updOtro = await db.query(`update professional_schedules set ends = '10:00' where professional_id = $1`, [equipo]);
check(updOtro.affectedRows === 0, 'no cambia el horario de otro profesional');
await expectError(`select * from staff_users()`, [], 'no_autorizado', 'no gestiona usuarios');
await expectError(`select staff_report(current_date, current_date)`, [], 'no_autorizado', 'no ve reportes');

console.log('\nUsuarios y reportes');
await as(recep);
await expectError(`select * from staff_users()`, [], 'no_autorizado', 'recepción no gestiona usuarios');
await expectError(`select staff_update_user($1, 'X Y', 'admin', true)`, [recep], 'no_autorizado', 'recepción no se sube a administración');
await as(admin);
const usuarios = (await db.query(`select * from staff_users()`)).rows;
check(usuarios.length === 3 && usuarios.some((x) => x.email === 'sofia@x.co' && x.professional_id === sofia), 'administración ve los 3 usuarios del equipo con su ficha');
await expectError(`select staff_update_user($1, 'Dueña', 'reception', true)`, [admin], 'no_quitar_propio_acceso', 'no se quita su propio acceso');
await db.query(`select staff_update_user($1, 'Laura Recepción', 'reception', false)`, [recep]);
await as(recep);
await expectError(`select * from staff_agenda(now(), now() + interval '1 day')`, [], 'no_autorizado', 'un usuario desactivado pierde el acceso');
await as(admin);
await db.query(`select staff_update_user($1, 'Laura Recepción', 'reception', true)`, [recep]);
const rep = (await q1(`select staff_report(current_date, current_date + 30) as r`)).r;
check(rep.total > 0 && rep.profesionales.length >= 2 && rep.profesionales.every((p) => p.capacidad > 0), `reporte: ${rep.total} citas, ${rep.profesionales.length} profesionales con capacidad`);

console.log('\nHoras ocupadas nunca aparecen libres');
{
  const D = (await q1(`select ($1::date + 14)::text as d`, [lunes])).d; // un lunes sin citas
  const p2 = (n) => String(n).padStart(2, '0');
  const at = (h, m = 0) => `${D}T${p2(h)}:${p2(m)}:00-05:00`;
  const ms = (x) => new Date(x).getTime();
  const MIN = 60000;
  const libresDe = async (svc, pro, dia = D) => (await db.query(`select s from public_availability($1, $2::date, $3) s`, [svc, dia, pro])).rows.map((r) => ms(r.s));
  const chocan = (lista, desde, hasta, dur) => lista.filter((x) => x < ms(hasta) && x + dur * MIN > ms(desde));
  const durMani = (await q1(`select duration_min from services where id = $1`, [manicure])).duration_min;
  const largo = await q1(`select id, duration_min from services where duration_min >= 90 and active order by duration_min desc limit 1`);
  const finMani = new Date(ms(at(10)) + durMani * MIN).toISOString();

  await as(recep);
  const cEq = (await q1(`select staff_create_appointment($1, $2::timestamptz, $3, 'Ocupa Equipo', '3150000001') as id`, [manicure, at(10), equipo])).id;
  await as(null, '7.7.7.1');
  let lEq = await libresDe(manicure, equipo);
  check(chocan(lEq, at(10), finMani, durMani).length === 0, `cita de 10:00 con Equipo Spazio: ninguna hora que se cruce aparece libre (${lEq.length} libres)`);
  check(lEq.includes(ms(at(10)) - durMani * MIN) && lEq.includes(ms(finMani)), 'las horas justo antes y justo después sí siguen libres');
  const lLargo = await libresDe(largo.id, equipo);
  check(chocan(lLargo, at(10), finMani, largo.duration_min).length === 0, `un servicio de ${largo.duration_min} min no se ofrece encima de esa cita`);

  // Con todos los profesionales ocupados, la hora desaparece de la web y no se puede reservar
  await as(recep);
  await db.query(`select staff_create_appointment($1, $2::timestamptz, $3, 'Ocupa Sofía', '3150000002')`, [manicure, at(10), sofia]);
  await as(null, '7.7.7.2');
  const lTodos = await libresDe(manicure, null);
  check(chocan(lTodos, at(10), finMani, durMani).length === 0, 'con todo el equipo ocupado a las 10:00, la web no ofrece esa franja');
  await expectError(`select * from public_book($1, $2::timestamptz, 'Intrusa', '3159990001', 'Calle 9 # 9-9', null, true)`, [manicure, at(10)], 'horario_ocupado', 'reservar a las 10:00 igual se rechaza');
  await expectError(`select * from public_book($1, $2::timestamptz, 'Intrusa', '3159990001', 'Calle 9 # 9-9', null, true)`, [manicure, at(9, 45)], 'horario_ocupado', 'reservar a las 9:45 (se cruza) también se rechaza');

  // Bloqueos: del salón y de un profesional
  await as(recep);
  await db.query(`insert into time_off (salon_id, during, reason) select salon_id, tstzrange($1::timestamptz, $2::timestamptz), 'Capacitación' from professionals limit 1`, [at(15), at(16)]);
  await db.query(`insert into time_off (salon_id, professional_id, during, reason) select salon_id, $3, tstzrange($1::timestamptz, $2::timestamptz), 'Cita médica' from professionals limit 1`, [at(17), at(17, 30), equipo]);
  await as(null, '7.7.7.3');
  check(chocan(await libresDe(manicure, null), at(15), at(16), durMani).length === 0, 'un cierre del salón de 3 a 4 p. m. quita esas horas');
  check(chocan(await libresDe(manicure, equipo), at(17), at(17, 30), durMani).length === 0, 'el bloqueo de un profesional quita sus horas');

  // Cancelar libera; reprogramar libera la anterior y ocupa la nueva
  await as(recep);
  await db.query(`select set_appointment_status($1, 'cancelled')`, [cEq]);
  await as(null, '7.7.7.4');
  lEq = await libresDe(manicure, equipo);
  check(lEq.includes(ms(at(10))), 'al cancelar, la hora vuelve a aparecer libre');
  await as(recep);
  const cSo = (await q1(`select id from appointments where professional_id = $1 and starts_at = $2::timestamptz`, [sofia, at(10)])).id;
  await db.query(`select staff_reschedule($1, $2::timestamptz, $3)`, [cSo, at(11), sofia]);
  const lSo = (await db.query(`select s from staff_availability($1, $2::date, $3) s`, [manicure, D, sofia])).rows.map((r) => ms(r.s));
  check(lSo.includes(ms(at(10))) && chocan(lSo, at(11), new Date(ms(at(11)) + durMani * MIN), durMani).length === 0, 'al reprogramar, se libera la hora anterior y se ocupa la nueva (también en el panel)');

  // Ninguna hora termina después del cierre, ni empieza antes de la anticipación mínima
  await as(null, '7.7.7.5');
  const cierre = (await q1(`select closes::text as c from public_salon_info('spazio') where weekday = 1`)).c;
  check((await libresDe(largo.id, null)).every((x) => x + largo.duration_min * MIN <= ms(`${D}T${cierre}-05:00`)), `ningún servicio de ${largo.duration_min} min termina después del cierre (${cierre.slice(0, 5)})`);
  const hoyB = (await q1(`select ((now() at time zone 'America/Bogota')::date)::text as d`)).d;
  check((await libresDe(manicure, null, hoyB)).every((x) => x >= Date.now() + 59 * MIN), 'hoy no se ofrecen horas con menos de 1 hora de anticipación ni pasadas');
}

console.log('\nGalería y promociones');
await as(admin);
const salon = (await q1(`select auth_salon() as s`)).s;
const foto = '00000000-0000-4000-8000-000000000001';
await db.query(`insert into storage.objects (bucket_id, name) values ('web', $1)`, [`galeria/${foto}.webp`]);
await db.query(`insert into gallery_photos (salon_id, path, caption, alt, width, height) values ($1, $2, 'Uñas', 'Manicure en tono vino', 1200, 1600)`, [salon, `galeria/${foto}.webp`]);
await db.query(`insert into gallery_photos (salon_id, path, caption, alt, width, height, active) values ($1, $2, 'Cabello', 'Foto oculta', 800, 800, false)`, [salon, 'galeria/00000000-0000-4000-8000-000000000002.webp']);
await expectError(`insert into storage.objects (bucket_id, name) values ('web', '../otra/cosa.php')`, [], 'row-level security', 'administración no sube archivos con nombre arbitrario');
await expectError(`insert into gallery_photos (salon_id, path, caption, alt, width, height) values ($1, 'http://malo.co/x.webp', 'Uñas', 'Ruta externa', 10, 10)`, [salon], 'gallery_photos_path_check', 'la galería no acepta rutas externas');
await db.query(`insert into promotions (salon_id, title, body, highlight) values ($1, 'Diciembre de brillo', 'Manicure + pedicure', '20%')`, [salon]);
await db.query(`insert into promotions (salon_id, title, starts_on) values ($1, 'Promo futura', current_date + 10)`, [salon]);
await db.query(`insert into promotions (salon_id, title, starts_on, ends_on) values ($1, 'Promo vencida', current_date - 10, current_date - 1)`, [salon]);
await db.query(`insert into promotions (salon_id, title, active) values ($1, 'Promo pausada', false)`, [salon]);
await expectError(`insert into promotions (salon_id, title, starts_on, ends_on) values ($1, 'Al revés', current_date, current_date - 1)`, [salon], 'promotions_fechas', 'una promoción no termina antes de empezar');
check((await db.query(`select * from audit_log where entity in ('gallery_photos', 'promotions')`)).rows.length >= 6, 'los cambios de galería y promociones quedan en auditoría');
await as(null, '9.9.9.9');
const galPub = (await db.query(`select * from public_gallery('spazio')`)).rows;
check(galPub.length === 1 && galPub[0].caption === 'Uñas', 'el visitante ve solo las fotos visibles');
const proPub = (await db.query(`select * from public_promotions('spazio')`)).rows;
check(proPub.length === 1 && proPub[0].title === 'Diciembre de brillo', 'el visitante ve solo la promoción vigente (no la futura, vencida ni pausada)');
await expectError(`select * from gallery_photos`, [], 'permission denied', 'el visitante no lee la tabla de la galería');
await expectError(`select * from promotions`, [], 'permission denied', 'el visitante no lee la tabla de promociones');
await expectError(`insert into storage.objects (bucket_id, name) values ('web', 'galeria/00000000-0000-4000-8000-000000000003.webp')`, [], 'row-level security', 'el visitante no sube fotos');
check((await db.query(`select * from storage.objects`)).rows.length === 0, 'el visitante no lista los archivos');
for (const quien of [recep, proUid]) {
  await as(quien);
  check((await db.query(`select * from gallery_photos`)).rows.length === 0 && (await db.query(`select * from promotions`)).rows.length === 0, `${quien === recep ? 'recepción' : 'el profesional'} no ve la galería ni las promociones del panel`);
  check((await db.query(`update promotions set title = 'Hack'`)).affectedRows === 0, `${quien === recep ? 'recepción' : 'el profesional'} no cambia promociones`);
  await expectError(`insert into storage.objects (bucket_id, name) values ('web', 'galeria/00000000-0000-4000-8000-000000000004.webp')`, [], 'row-level security', `${quien === recep ? 'recepción' : 'el profesional'} no sube fotos`);
  check((await db.query(`delete from storage.objects`)).affectedRows === 0, `${quien === recep ? 'recepción' : 'el profesional'} no borra fotos`);
}
await as(admin);
check((await db.query(`delete from storage.objects where name = $1`, [`galeria/${foto}.webp`])).affectedRows === 1, 'administración borra sus fotos');

console.log('\nLogo del salón');
const logo1 = 'marca/00000000-0000-4000-8000-0000000000a1.png';
const logo2 = 'marca/00000000-0000-4000-8000-0000000000a2.webp';
await as(admin);
await db.query(`insert into storage.objects (bucket_id, name) values ('web', $1), ('web', $2)`, [logo1, logo2]);
check(true, 'administración sube el logo a la carpeta marca/ (PNG y WebP)');
await expectError(`insert into storage.objects (bucket_id, name) values ('web', 'marca/logo.svg')`, [], 'row-level security', 'el logo no se sube con un nombre o formato arbitrario (SVG)');
await expectError(`select cambiar_logo('marca/00000000-0000-4000-8000-0000000000ff.png')`, [], 'archivo_no_encontrado', 'no se puede poner como logo un archivo que no existe');
check((await q1(`select cambiar_logo($1) as antes`, [logo1])).antes === null, 'administración cambia el logo (antes no había)');
check((await q1(`select cambiar_logo($1) as antes`, [logo2])).antes === logo1, 'al cambiarlo otra vez devuelve el anterior, para borrar ese archivo');
check((await db.query(`select * from audit_log where entity = 'salons' and diff -> 'despues' ->> 'logo_path' = $1`, [logo2])).rows.length === 1, 'el cambio de logo queda en auditoría');
for (const quien of [recep, proUid]) {
  await as(quien);
  await expectError(`select cambiar_logo(null)`, [], 'no_autorizado', `${quien === recep ? 'recepción' : 'el profesional'} no cambia el logo`);
  await expectError(`insert into storage.objects (bucket_id, name) values ('web', 'marca/00000000-0000-4000-8000-0000000000b1.png')`, [], 'row-level security', `${quien === recep ? 'recepción' : 'el profesional'} no sube logos`);
}
await as(null, '9.9.9.9');
check((await q1(`select logo_path from public_marca('spazio')`)).logo_path === logo2, 'el visitante lee la ruta del logo actual');
await expectError(`select cambiar_logo(null)`, [], 'permission denied', 'el visitante no cambia el logo');
await expectError(`update salons set logo_path = null`, [], 'permission denied', 'el visitante no escribe en la tabla de salones');
await as(admin);
check((await db.query(`update salons set logo_path = null`)).affectedRows === 0, 'ni la administración edita la tabla de salones directamente');
check((await q1(`select cambiar_logo(null) as antes`)).antes === logo2, 'volver al logo original devuelve el que estaba');
await as(null, '9.9.9.9');
check((await q1(`select logo_path from public_marca('spazio')`)).logo_path === null, 'después de volver al original, la web usa el logo de siempre');
await asAdminDb();
await expectError(`update salons set logo_path = 'https://malo.co/logo.png'`, [], 'salons_logo_path_check', 'la ruta del logo no puede apuntar fuera del bucket');
await db.query(`delete from storage.objects where name in ($1, $2)`, [logo1, logo2]);

console.log('\nConfiguración de la base');
await asAdminDb();
check((await db.query(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).rows.length === 0, 'toda tabla de public tiene RLS');
await expectError(
  `insert into appointments (salon_id, customer_id, professional_id, service_id, starts_at, ends_at, price_cop)
   select salon_id, customer_id, professional_id, service_id, starts_at + interval '10 minutes', ends_at + interval '10 minutes', 0
   from appointments where status = 'pending' limit 1`, [], 'appointments_no_overlap', 'la restricción de exclusión bloquea citas cruzadas aunque el código falle');

console.log(`\n${ok} correctas, ${fail} fallidas`);
process.exitCode = fail ? 1 : 0;
