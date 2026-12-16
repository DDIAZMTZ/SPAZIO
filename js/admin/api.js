// Operaciones del panel. La seguridad real está en RLS y en las funciones de la base de datos:
// aquí solo se llama a lo que el rol de la cuenta tiene permitido.
import { supabase } from '../lib/supabase.js';
import { rpc, traducir } from '../api/citas.js';

async function q(promesa) {
  const { data, error } = await promesa;
  if (error) {
    const err = new Error(traducir(error));
    err.codigo = error.message;
    throw err;
  }
  return data;
}

// ---- Sesión ----
export async function sesion() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}
export const ingresar = (email, password) => q(supabase.auth.signInWithPassword({ email, password }));
export const salir = () => supabase.auth.signOut();
export const recuperar = (email) =>
  q(supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/admin` }));
export const nuevaClave = (password) => q(supabase.auth.updateUser({ password }));

export async function perfil(uid) {
  return q(supabase.from('profiles').select('id, role, full_name, salon_id, active').eq('id', uid).maybeSingle());
}

// ---- Citas ----
export const agenda = (desdeISO, hastaISO) => rpc('staff_agenda', { p_from: desdeISO, p_to: hastaISO });
export const cambiarEstado = (id, estado) => rpc('set_appointment_status', { p_id: id, p_status: estado });
export const reprogramar = (id, inicioISO, profesionalId = null) =>
  rpc('staff_reschedule', { p_id: id, p_start: inicioISO, p_professional: profesionalId });
export const horariosLibres = (servicioId, ymd, profesionalId = null) =>
  rpc('staff_availability', { p_service: servicioId, p_date: ymd, p_professional: profesionalId });
export const crearCita = ({ servicioId, inicioISO, profesionalId, nombre, telefono, direccion, notas }) =>
  rpc('staff_create_appointment', {
    p_service: servicioId,
    p_start: inicioISO,
    p_professional: profesionalId || null,
    p_name: nombre,
    p_phone: telefono,
    p_address: direccion || null,
    p_notes: notas || null,
  });

// ---- Clientes ----
export const clientes = () => rpc('staff_customers');
export const editarCliente = (id, cambios) => q(supabase.from('customers').update(cambios).eq('id', id));

// ---- Servicios ----
export const categorias = () => q(supabase.from('specialties').select('id, name, slug, sort_order').order('sort_order'));
export const servicios = () =>
  q(
    supabase
      .from('services')
      .select('id, name, description, duration_min, price_cop, sort_order, active, specialty_id')
      .order('sort_order')
      .order('name')
  );
export const crearServicio = (datos) => q(supabase.from('services').insert(datos).select('id').single());
export const editarServicio = (id, cambios) => q(supabase.from('services').update(cambios).eq('id', id));

// ---- Profesionales ----
export const profesionales = () =>
  q(supabase.from('professionals').select('id, full_name, active, sort_order, profile_id').order('sort_order').order('full_name'));
export const crearProfesional = (datos) => q(supabase.from('professionals').insert(datos).select('id').single());
export const editarProfesional = (id, cambios) => q(supabase.from('professionals').update(cambios).eq('id', id));
export const serviciosDe = () => q(supabase.from('professional_services').select('professional_id, service_id'));
export const horariosDe = () =>
  q(supabase.from('professional_schedules').select('professional_id, weekday, starts, ends').order('weekday'));

export async function guardarServiciosDe(proId, ids) {
  await q(supabase.from('professional_services').delete().eq('professional_id', proId));
  if (ids.length) await q(supabase.from('professional_services').insert(ids.map((service_id) => ({ professional_id: proId, service_id }))));
}
export async function guardarHorarioDe(proId, filas) {
  await q(supabase.from('professional_schedules').delete().eq('professional_id', proId));
  if (filas.length) await q(supabase.from('professional_schedules').insert(filas.map((f) => ({ ...f, professional_id: proId }))));
}
export async function asignarServicioATodos(servicioId, proIds) {
  if (proIds.length) await q(supabase.from('professional_services').insert(proIds.map((professional_id) => ({ professional_id, service_id: servicioId }))));
}

// ---- Horario del salón y cierres ----
export const horarioSalon = () => q(supabase.from('salon_hours').select('weekday, opens, closes').order('weekday'));
export async function guardarHorarioSalon(salonId, filas) {
  const abiertos = filas.map((f) => f.weekday);
  if (filas.length) await q(supabase.from('salon_hours').upsert(filas.map((f) => ({ ...f, salon_id: salonId }))));
  const cerrar = [0, 1, 2, 3, 4, 5, 6].filter((d) => !abiertos.includes(d));
  if (cerrar.length) await q(supabase.from('salon_hours').delete().eq('salon_id', salonId).in('weekday', cerrar));
}
export const todosLosCierres = () =>
  q(supabase.from('time_off').select('id, professional_id, during, reason, created_at').order('created_at', { ascending: false }).limit(300));
export const crearCierre = ({ salonId, profesionalId, desdeISO, hastaISO, motivo }) =>
  q(
    supabase.from('time_off').insert({
      salon_id: salonId,
      professional_id: profesionalId || null,
      during: `[${desdeISO},${hastaISO})`,
      reason: motivo || null,
    })
  );
export const borrarCierre = (id) => q(supabase.from('time_off').delete().eq('id', id));

// ---- Tiempo real ----
export function escucharCitas(alCambiar) {
  const canal = supabase
    .channel('panel-citas')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, (p) => alCambiar(p))
    .subscribe();
  return () => supabase.removeChannel(canal);
}
