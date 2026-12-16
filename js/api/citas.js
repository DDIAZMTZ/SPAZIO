// Una función por operación. Todo lo delicado pasa por funciones de la base de datos.
import { supabase } from '../lib/supabase.js';

const MENSAJES = {
  horario_ocupado: 'Ese horario ya fue tomado. Elige otro.',
  fuera_de_horario: 'Ese horario está fuera de atención.',
  fecha_invalida: 'La fecha elegida no es válida. Reserva con al menos 30 minutos de anticipación.',
  limite_citas: 'Ya tienes el máximo de citas activas. Cancela una o espera a tu próxima cita.',
  fuera_de_plazo: 'Ya no es posible cancelar en línea. Escríbenos por WhatsApp.',
  profesional_invalido: 'Ese profesional no atiende este servicio.',
  servicio_invalido: 'Ese servicio no está disponible.',
  estado_invalido: 'La cita ya no se puede modificar.',
};

const GENERICO = 'No pudimos completar la operación. Inténtalo de nuevo.';

async function rpc(nombre, params) {
  const { data, error } = await supabase.rpc(nombre, params);
  if (error) {
    const err = new Error(MENSAJES[error.message] ?? GENERICO);
    err.codigo = error.message;
    throw err;
  }
  return data;
}

export const catalogo = () => rpc('public_catalog', { p_salon_slug: 'spazio' });

export const profesionales = (serviceId) => rpc('list_professionals', { p_service: serviceId });

export const disponibilidad = (serviceId, professionalId, ymd) =>
  rpc('get_availability', { p_service: serviceId, p_professional: professionalId, p_date: ymd });

export const reservar = ({ serviceId, professionalId, startISO }) =>
  rpc('book_appointment', { p_service: serviceId, p_professional: professionalId, p_start: startISO });

export const cancelar = (id) => rpc('cancel_appointment', { p_id: id });

export const misCitas = () => rpc('my_appointments');

export const agenda = (desdeISO, hastaISO) => rpc('staff_agenda', { p_from: desdeISO, p_to: hastaISO });

export const cambiarEstado = (id, estado) => rpc('set_appointment_status', { p_id: id, p_status: estado });
