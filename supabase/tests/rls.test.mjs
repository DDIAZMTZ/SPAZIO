// Pruebas de seguridad y reservas: aplica las migraciones en PGlite (Postgres embebido) emulando Supabase.
// Uso: npm test
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2] || fileURLToPath(new URL('../migrations/', import.meta.url));
const db = new PGlite({ extensions: { btree_gist } });

let ok = 0, fail = 0;
const check = (cond, msg) => { if (cond) { ok++; console.log('  ✔', msg); } else { fail++; console.log('  ✘', msg); } };
async function expectError(sql, params, contains, msg) {
  try { await db.query(sql, params); check(false, `${msg} (no falló)`); }
  catch (e) { check(String(e.message).includes(contains), `${msg} → ${e.message}`); }
}

// ---- Emulación mínima de Supabase ----
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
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

// ---- Usuarios ----
const mk = async (email, meta) => (await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, meta])).rows[0].id;
const ana = await mk('ana@x.co', { full_name: 'Ana Pérez', phone: '+573001112233', whatsapp_opt_in: true, privacy_accepted: true });
const beto = await mk('beto@x.co', { full_name: 'Beto', phone: 'xx', role: 'admin' });
const maria = await mk('maria@x.co', { full_name: 'María Uñas' });
const rec = await mk('rec@x.co', { full_name: 'Recepción' });
await db.exec(`select configurar_profesional('maria@x.co', array['unas']); select asignar_rol('rec@x.co', 'reception');`);

console.log('\nPerfiles');
const perfiles = (await db.query(`select full_name, role, phone, whatsapp_opt_in, privacy_accepted_at is not null as priv from profiles order by created_at`)).rows;
console.log(perfiles);
check(perfiles.find((p) => p.full_name === 'Beto').role === 'client', 'role en user_metadata se ignora: Beto nace client');
check(perfiles.find((p) => p.full_name === 'Beto').phone === null, 'teléfono inválido se guarda como null');
check(perfiles.find((p) => p.full_name === 'María Uñas').role === 'professional', 'configurar_profesional asigna rol');

const as = async (uid) => { await db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; set role ${uid ? 'authenticated' : 'anon'};`); };
const asAdmin = async () => db.exec(`reset role; set request.jwt.claim.sub = '';`);

// Próximo lunes (hora Bogotá)
const lunes = (await db.query(`select ((now() at time zone 'America/Bogota')::date + ((8 - extract(isodow from now() at time zone 'America/Bogota')::int) % 7) + 7)::text as d`)).rows[0].d;
const manicure = (await db.query(`select id from services where name = 'Manicure tradicional'`)).rows[0].id;
const corte = (await db.query(`select id from services where name = 'Corte y cepillado'`)).rows[0].id;

console.log('\nAnónimo');
await as(null);
const cat = (await db.query(`select * from public_catalog('spazio')`)).rows;
check(cat.length === 10, `catálogo público visible sin cuenta (${cat.length} servicios)`);
await expectError(`select * from profiles`, [], 'permission denied', 'anónimo no lee perfiles');
await expectError(`select * from get_availability($1, $2, $3)`, [manicure, maria, lunes], 'permission denied', 'anónimo no consulta disponibilidad');

console.log('\nCliente Ana');
await as(ana);
const pros = (await db.query(`select * from list_professionals($1)`, [manicure])).rows;
check(pros.length === 1 && pros[0].id === maria, 've a María para manicure');
check((await db.query(`select * from list_professionals($1)`, [corte])).rows.length === 0, 'nadie atiende corte aún');
const slots = (await db.query(`select * from get_availability($1, $2, $3::date) as s`, [manicure, maria, lunes])).rows;
check(slots.length > 0, `${slots.length} horas libres el ${lunes}`);
const primero = slots[0].s;
console.log('    primera hora:', new Date(primero).toISOString());
const cita1 = (await db.query(`select book_appointment($1, $2, $3) as id`, [manicure, maria, primero])).rows[0].id;
check(Boolean(cita1), 'Ana reserva');
const slots2 = (await db.query(`select * from get_availability($1, $2, $3::date) as s`, [manicure, maria, lunes])).rows;
check(!slots2.some((r) => +new Date(r.s) === +new Date(primero)), 'la hora reservada ya no aparece libre');
check(slots2.length < slots.length, 'menos horas libres tras reservar');
await expectError(`select book_appointment($1, $2, $3)`, [manicure, maria, `${lunes}T06:00:00-05:00`], 'fuera_de_horario', 'no reserva a las 6 a. m.');
await expectError(`select book_appointment($1, $2, $3)`, [corte, maria, primero], 'profesional_invalido', 'no reserva servicio no asignado');
await expectError(`select book_appointment($1, $2, now() + interval '5 minutes')`, [manicure, maria], 'fecha_invalida', 'no reserva con menos de 30 min');
await expectError(`update profiles set role = 'admin' where id = $1`, [ana], 'permission denied', 'no puede volverse admin');
await expectError(`insert into appointments (salon_id, client_id, professional_id, service_id, starts_at, ends_at, price_cop) values (gen_random_uuid(), $1, $2, $3, now(), now() + interval '1 hour', 0)`, [ana, maria, manicure], 'permission denied', 'no inserta citas directo');
await db.query(`update profiles set full_name = 'Ana María Pérez' where id = $1`, [ana]);
check((await db.query(`select full_name from profiles where id = $1`, [ana])).rows[0].full_name === 'Ana María Pérez', 'puede editar su nombre');
check((await db.query(`select * from audit_log`)).rows.length === 0, 'no ve la auditoría');
await expectError(`select * from staff_agenda(now(), now() + interval '1 day')`, [], 'no_autorizado', 'no ve la agenda del personal');
const mias = (await db.query(`select * from my_appointments()`)).rows;
check(mias.length === 1 && mias[0].can_cancel === true, 've su cita y puede cancelarla');

console.log('\nCliente Beto (otro cliente)');
await as(beto);
check((await db.query(`select * from appointments`)).rows.length === 0, 'Beto no ve las citas de Ana');
check((await db.query(`select * from profiles`)).rows.length === 1, 'Beto solo ve su perfil');
await expectError(`select book_appointment($1, $2, $3)`, [manicure, maria, primero], 'horario_ocupado', 'Beto no puede tomar la misma hora');
await expectError(`select cancel_appointment($1)`, [cita1], 'no_autorizado', 'Beto no cancela la cita de Ana');
await expectError(`select set_appointment_status($1, 'completed')`, [cita1], 'no_autorizado', 'Beto no cambia estados');

console.log('\nProfesional María');
await as(maria);
const ag = (await db.query(`select * from staff_agenda(now(), now() + interval '20 days')`)).rows;
check(ag.length === 1 && ag[0].client_name === 'Ana María Pérez' && ag[0].price_cop === null, 've su cita con nombre del cliente y sin ingresos');
await db.query(`select set_appointment_status($1, 'in_service')`, [cita1]);
check((await db.query(`select status from appointments where id = $1`, [cita1])).rows[0].status === 'in_service', 'marca en servicio');

console.log('\nRecepción');
await as(rec);
check((await db.query(`select * from profiles`)).rows.length === 4, 'recepción ve los perfiles del salón');
check((await db.query(`select * from staff_agenda(now(), now() + interval '20 days')`)).rows.length === 1, 'recepción ve la agenda del salón');
const upd = await db.query(`update services set price_cop = 1`);
check(upd.affectedRows === 0, `recepción no cambia precios (filas afectadas: ${upd.affectedRows})`);
await db.query(`select set_appointment_status($1, 'confirmed')`, [cita1]);

console.log('\nCancelación y concurrencia');
await as(ana);
await db.query(`select cancel_appointment($1)`, [cita1]);
check((await db.query(`select status from appointments where id = $1`, [cita1])).rows[0].status === 'cancelled', 'Ana cancela');
await as(beto);
check(Boolean((await db.query(`select book_appointment($1, $2, $3) as id`, [manicure, maria, primero])).rows[0].id), 'la hora liberada se puede volver a reservar');
// Límite de 5 citas activas
const libres = (await db.query(`select * from get_availability($1, $2, ($3::date + 1)) as s`, [manicure, maria, lunes])).rows;
for (let i = 0; i < 4; i++) await db.query(`select book_appointment($1, $2, $3)`, [manicure, maria, libres[i * 4].s]);
await expectError(`select book_appointment($1, $2, $3)`, [manicure, maria, libres[20].s], 'limite_citas', 'límite de 5 citas activas por cliente');

console.log('\nConfiguración');
await asAdmin();
check((await db.query(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`)).rows.length === 0, 'toda tabla de public tiene RLS');
const audit = (await db.query(`select action, entity from audit_log order by id`)).rows;
check(audit.some((a) => a.action === 'book') && audit.some((a) => a.action === 'cancel') && audit.some((a) => a.entity === 'profiles'), `auditoría registra reservas, cancelaciones y cambios de rol (${audit.length} filas)`);
// Exclusión directa, aunque el código falle
await expectError(`insert into appointments (salon_id, client_id, professional_id, service_id, starts_at, ends_at, price_cop)
  select salon_id, client_id, professional_id, service_id, starts_at + interval '10 minutes', ends_at, 0 from appointments where status = 'confirmed' limit 1`, [], 'appointments_no_overlap', 'la restricción de exclusión bloquea citas cruzadas');

console.log(`\n${ok} correctas, ${fail} fallidas`);
process.exit(fail ? 1 : 0);
