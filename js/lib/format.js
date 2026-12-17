// Fechas en la zona del salón (America/Bogota) y dinero en COP sin decimales.
export const TZ = 'America/Bogota';

const fHora = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const fFecha = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fYmd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fDiaCorto = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'short' });
const fDiaNum = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', day: 'numeric' });
const fMes = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', month: 'short' });
const fFechaYmd = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const fCop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export const hora = (iso) => fHora.format(new Date(iso));
export const fecha = (iso) => fFecha.format(new Date(iso));
export const fechaHora = (iso) => `${fecha(iso)} · ${hora(iso)}`;

export const precio = (cop) => (Number(cop) > 0 ? fCop.format(cop) : 'Valor en el salón');
export const duracion = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);

// Día calendario en Bogotá como 'YYYY-MM-DD'
export const hoyYmd = () => fYmd.format(new Date());

export function sumarDias(ymd, n) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const aUtc = (ymd) => new Date(`${ymd}T12:00:00Z`);
export const diaCorto = (ymd) => fDiaCorto.format(aUtc(ymd)).replace('.', '');
export const diaNum = (ymd) => fDiaNum.format(aUtc(ymd));
export const mesCorto = (ymd) => fMes.format(aUtc(ymd)).replace('.', '');
export const fechaLarga = (ymd) => fFechaYmd.format(aUtc(ymd));

// Inicio del día en Bogotá. Colombia no tiene horario de verano: UTC-5 todo el año.
export const inicioDia = (ymd) => new Date(`${ymd}T00:00:00-05:00`).toISOString();

export const ESTADOS = {
  pending: 'Pendiente',
  confirmed: 'Confirmada',
  in_service: 'En servicio',
  completed: 'Atendida',
  cancelled: 'Cancelada',
  no_show: 'No asistió',
};

// Hora del día (0–23) en Bogotá, para agrupar horarios en mañana / tarde / noche.
const fH23 = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' });
export const horaNum = (iso) => Number(fH23.format(new Date(iso)));

// Día de la semana (0 = domingo) de una fecha 'YYYY-MM-DD'
export const diaSemana = (ymd) => aUtc(ymd).getUTCDay();

// Fecha 'YYYY-MM-DD' en Bogotá de un instante
export const ymdDe = (iso) => fYmd.format(new Date(iso));

// Mes y año, p. ej. "diciembre de 2026"
const fMesAnio = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', month: 'long', year: 'numeric' });
export const mesAnio = (ymd) => fMesAnio.format(aUtc(ymd));

// Celular para mostrar: +573001234567 → 300 123 4567
export function telVisible(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  const n = d.length === 12 && d.startsWith('57') ? d.slice(2) : d;
  return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : String(tel || '');
}

// Número para wa.me (solo dígitos, con indicativo de Colombia si falta)
export function telWa(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  return d.length === 10 && d.startsWith('3') ? `57${d}` : d;
}

// Nombres escritos todo en mayúsculas o todo en minúsculas se muestran como nombre propio
// ("DEL CARMEN MARTINEZ" → "Del Carmen Martinez"). Si ya vienen mezclados, se respetan.
export function nombrePropio(nombre) {
  const s = String(nombre || '').trim().replace(/\s+/g, ' ');
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  return s.toLocaleLowerCase('es-CO').replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('es-CO'));
}
