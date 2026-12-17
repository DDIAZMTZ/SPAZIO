// Una función por operación. Todo lo delicado pasa por funciones de la base de datos (RLS + SECURITY DEFINER).
import { supabase } from '../lib/supabase.js';

export const MENSAJES = {
  horario_ocupado: 'Ese horario acaba de ser tomado. Elige otro, por favor.',
  servicio_invalido: 'Ese servicio ya no está disponible.',
  salon_invalido: 'No encontramos el salón.',
  privacidad_requerida: 'Debes aceptar la política de tratamiento de datos.',
  nombre_invalido: 'Escribe tu nombre completo.',
  telefono_invalido: 'Escribe un número de celular válido.',
  direccion_invalida: 'Escribe tu dirección (mínimo 5 caracteres).',
  limite_citas: 'Este número ya tiene el máximo de reservas activas. Escríbenos por WhatsApp si necesitas otra.',
  demasiados_intentos: 'Hiciste muchas reservas seguidas. Espera un rato o escríbenos por WhatsApp.',
  no_autorizado: 'Tu cuenta no tiene permiso para esta acción.',
  cita_invalida: 'No encontramos esa cita.',
  estado_invalido: 'Esa cita ya no se puede modificar.',
  rango_invalido: 'El rango de fechas no es válido.',
  fuera_de_plazo: 'Faltan muy pocas horas para la cita: para cambiarla escríbenos por WhatsApp.',
  no_quitar_propio_acceso: 'No puedes quitarte a ti mismo el acceso de administración.',
  usuario_invalido: 'No encontramos ese usuario.',
  rol_invalido: 'Elige un rol válido.',
  profesional_invalido: 'Esa ficha de profesional ya está vinculada a otra cuenta.',
  correo_invalido: 'Escribe un correo válido.',
  correo_existente: 'Ya existe una cuenta con ese correo.',
  clave_invalida: 'La contraseña debe tener entre 8 y 72 caracteres.',
  archivo_no_encontrado: 'El archivo no terminó de subirse. Inténtalo de nuevo.',
};

export const GENERICO = 'No pudimos completar la operación. Revisa tu conexión e inténtalo de nuevo.';

export function traducir(error) {
  const codigo = String(error?.message || '');
  if (MENSAJES[codigo]) return MENSAJES[codigo];
  if (error?.code === '23505') return 'Ya existe un registro con esos datos.';
  if (error?.code === '42501' || codigo.includes('permission denied') || codigo.includes('row-level security'))
    return MENSAJES.no_autorizado;
  return GENERICO;
}

export async function rpc(nombre, params) {
  const { data, error } = await supabase.rpc(nombre, params);
  if (error) {
    const err = new Error(traducir(error));
    err.codigo = error.message;
    throw err;
  }
  return data;
}

// ---- Público (sin cuenta) ----
export const catalogo = () => rpc('public_catalog', { p_salon_slug: 'spazio' });

export const infoSalon = () => rpc('public_salon_info', { p_salon_slug: 'spazio' });

export const disponibilidad = (serviceId, ymd) =>
  rpc('public_availability', { p_service: serviceId, p_date: ymd, p_salon_slug: 'spazio' });

export const reservar = ({ serviceId, startISO, nombre, telefono, direccion, notas }) =>
  rpc('public_book', {
    p_service: serviceId,
    p_start: startISO,
    p_name: nombre,
    p_phone: telefono,
    p_address: direccion,
    p_notes: notas || null,
    p_privacy: true,
    p_salon_slug: 'spazio',
  }).then((filas) => (Array.isArray(filas) ? filas[0] : filas));

// ---- Mis reservas: el cliente se identifica con su nombre y su celular, sin contraseña ----
export const misReservas = (nombre, telefono) =>
  rpc('public_my_appointments', { p_name: nombre, p_phone: telefono, p_salon_slug: 'spazio' });

export const cancelarMiCita = (codigo, nombre, telefono) =>
  rpc('public_cancel', { p_code: codigo, p_name: nombre, p_phone: telefono, p_salon_slug: 'spazio' });

export const reagendarMiCita = (codigo, nombre, telefono, startISO) =>
  rpc('public_reschedule', { p_code: codigo, p_name: nombre, p_phone: telefono, p_start: startISO, p_salon_slug: 'spazio' })
    .then((filas) => (Array.isArray(filas) ? filas[0] : filas));
