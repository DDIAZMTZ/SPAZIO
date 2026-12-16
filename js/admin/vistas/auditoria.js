// Auditoría (solo administración): quién hizo qué y cuándo. Solo lectura.
import * as api from '../api.js';
import { el, vaciar, icono, I, vacio } from '../ui.js';
import { fechaLarga, ymdDe, hora, ESTADOS } from '../../lib/format.js';

const ENTIDADES = {
  appointments: 'Cita',
  services: 'Servicio',
  professionals: 'Profesional',
  time_off: 'Bloqueo de agenda',
  profiles: 'Usuario',
  salon_hours: 'Horario del salón',
  customers: 'Cliente',
};

const ACCIONES = {
  book_web: 'Reserva hecha en la web',
  book_salon: 'Cita creada en el panel',
  status: 'Cambio de estado',
  reschedule: 'Cita reprogramada en el panel',
  reschedule_web: 'El cliente reagendó su cita',
  cancel_web: 'El cliente canceló su cita',
  user_create: 'Usuario creado',
  user_update: 'Usuario modificado',
  user_password: 'Contraseña asignada',
  insert: 'Creado',
  update: 'Modificado',
  delete: 'Eliminado',
};

const ROLES = { admin: 'Administración', reception: 'Recepción', professional: 'Profesional' };

function detalle(r) {
  const d = r.diff || {};
  const fila = d.despues || d.antes || {};
  const partes = [];
  const nombre = fila.name || fila.full_name;
  if (nombre) partes.push(nombre);
  if (d.code || fila.code) partes.push(`Código ${d.code || fila.code}`);
  const est = d.estado || d.status || d.nuevo;
  if (est && ESTADOS[est]) partes.push(ESTADOS[est]);
  if (d.rol && ROLES[d.rol]) partes.push(ROLES[d.rol]);
  if (d.activo === false) partes.push('Desactivada');
  if (d.email) partes.push(d.email);
  if (fila.reason) partes.push(fila.reason);
  if (r.action === 'update' && d.antes && d.despues) {
    const cambios = Object.keys(d.despues).filter((k) => JSON.stringify(d.antes[k]) !== JSON.stringify(d.despues[k]) && !['updated_at'].includes(k));
    if (cambios.includes('price_cop')) partes.push(`Precio: ${d.antes.price_cop} → ${d.despues.price_cop}`);
    if (cambios.includes('active')) partes.push(d.despues.active ? 'Activado' : 'Desactivado');
  }
  return partes.join(' · ');
}

const estadoVista = { filtro: '' };

export async function render(raiz) {
  const [filas, usuarios] = await Promise.all([api.auditoria(), api.usuarios().catch(() => [])]);
  const nombres = new Map(usuarios.map((u) => [u.id, u.full_name]));
  const filtro = el(
    'select',
    { 'aria-label': 'Filtrar por tipo' },
    el('option', { value: '' }, 'Todo'),
    Object.entries(ENTIDADES).map(([k, t]) => el('option', { value: k, selected: estadoVista.filtro === k }, t))
  );
  const lista = el('ol', { class: 'auditoria' });

  function pintar() {
    const vis = filas.filter((r) => !estadoVista.filtro || r.entity === estadoVista.filtro);
    vaciar(lista);
    if (!vis.length) {
      lista.append(el('li', {}, vacio('No hay movimientos registrados.')));
      return;
    }
    let dia = '';
    for (const r of vis) {
      const ymd = ymdDe(r.at);
      if (ymd !== dia) {
        dia = ymd;
        lista.append(el('li', { class: 'auditoria__dia' }, fechaLarga(ymd)));
      }
      const quien = r.actor_id ? nombres.get(r.actor_id) || 'Usuario del equipo' : r.action.endsWith('_web') ? 'Cliente (web)' : 'Sistema';
      lista.append(
        el(
          'li',
          { class: 'auditoria__item' },
          el('span', { class: 'auditoria__hora' }, hora(r.at)),
          el(
            'div',
            {},
            el('p', { class: 'auditoria__que' }, `${ACCIONES[r.action] || r.action}`, el('span', { class: 'sub' }, ` · ${ENTIDADES[r.entity] || r.entity}`)),
            el('p', { class: 'sub' }, [quien, detalle(r)].filter(Boolean).join(' · '))
          )
        )
      );
    }
  }
  filtro.addEventListener('change', () => {
    estadoVista.filtro = filtro.value;
    pintar();
  });

  vaciar(raiz).append(
    el(
      'section',
      { class: 'tarjeta' },
      el('div', { class: 'filtros' }, el('label', { class: 'filtro-etq' }, icono(I.buscar), filtro), el('p', { class: 'tabla-resumen' }, `Últimos ${filas.length} movimientos`)),
      lista
    )
  );
  pintar();
}
