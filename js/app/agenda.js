// Agenda del personal. Profesional: sus citas. Recepción y administrador: todo el salón.
// Lo que cada rol ve lo decide la función staff_agenda en la base de datos.
import { requireRole, salir } from '../lib/guard.js';
import { el, vaciar, mostrarAviso } from '../lib/dom.js';
import * as fmt from '../lib/format.js';
import * as api from '../api/citas.js';

const $ = (sel) => document.querySelector(sel);
const ui = {
  fecha: $('[data-fecha]'),
  lista: $('[data-lista]'),
  aviso: $('[data-aviso]'),
  resumen: $('[data-resumen-dia]'),
  titulo: $('[data-titulo-dia]'),
};

const ROLES = {
  professional: ['Mi agenda', 'Tus citas del día. Marca cada una cuando la atiendas.'],
  reception: ['Recepción', 'Todas las citas del salón, por hora.'],
  admin: ['Administración', 'Todas las citas del salón, por hora.'],
};

const ACCIONES = {
  confirmed: [['in_service', 'Iniciar'], ['completed', 'Atendida'], ['no_show', 'No asistió'], ['cancelled', 'Cancelar']],
  pending: [['confirmed', 'Confirmar'], ['cancelled', 'Cancelar']],
  in_service: [['completed', 'Atendida']],
};

let me = null;
let dia = fmt.hoyYmd();

function telefonoWa(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  return d ? `https://wa.me/${d}` : null;
}

function turno(c) {
  const verTodo = me.role !== 'professional';
  const info = el(
    'div',
    { class: 'turno__info' },
    el('strong', {}, c.client_name),
    el('span', {}, verTodo ? `${c.service_name} · con ${c.professional_name}` : c.service_name),
    c.client_phone ? el('a', { href: telefonoWa(c.client_phone), target: '_blank', rel: 'noopener' }, `WhatsApp ${c.client_phone}`) : null
  );
  const acciones = el('div', { class: 'turno__acciones' }, el('span', { class: `badge badge--${c.status}` }, fmt.ESTADOS[c.status] ?? c.status));
  for (const [estado, texto] of ACCIONES[c.status] ?? []) {
    const b = el('button', { type: 'button', class: estado === 'cancelled' ? 'btn btn--texto' : 'btn btn--borde btn--sm' }, texto);
    b.addEventListener('click', async () => {
      if (estado === 'cancelled' && !window.confirm(`¿Cancelar la cita de ${c.client_name}?`)) return;
      b.disabled = true;
      try {
        await api.cambiarEstado(c.id, estado);
        cargar();
      } catch (e) {
        b.disabled = false;
        mostrarAviso(ui.aviso, 'error', e.message);
      }
    });
    acciones.append(b);
  }
  return el(
    'article',
    { class: `turno turno--${c.status}` },
    el('div', { class: 'turno__hora' }, fmt.hora(c.starts_at), el('small', {}, `hasta ${fmt.hora(c.ends_at)}`)),
    info,
    acciones
  );
}

async function cargar() {
  ui.fecha.value = dia;
  ui.titulo.textContent = dia === fmt.hoyYmd() ? 'Agenda de hoy' : fmt.fechaLarga(dia).replace(/^./, (l) => l.toUpperCase());
  mostrarAviso(ui.aviso, 'info', '');
  vaciar(ui.lista).append(el('p', { class: 'cargando' }, 'Cargando…'));
  try {
    const citas = (await api.agenda(fmt.inicioDia(dia), fmt.inicioDia(fmt.sumarDias(dia, 1)))) ?? [];
    const activas = citas.filter((c) => !['cancelled', 'no_show'].includes(c.status));
    ui.resumen.textContent = `${activas.length} ${activas.length === 1 ? 'cita' : 'citas'}`;
    vaciar(ui.lista).append(...(citas.length ? citas.map(turno) : [el('p', { class: 'vacio' }, 'No hay citas para este día.')]));
  } catch (e) {
    vaciar(ui.lista);
    mostrarAviso(ui.aviso, 'error', e.message);
  }
}

async function iniciar() {
  me = await requireRole(['professional', 'reception', 'admin']);
  if (!me) return;
  const [rol, desc] = ROLES[me.role];
  $('[data-rol]').textContent = rol;
  $('[data-rol-desc]').textContent = desc;
  $('[data-usuario]').textContent = me.full_name;
  $('[data-salir]').addEventListener('click', salir);
  document.getElementById('contenido').hidden = false;

  document.querySelectorAll('[data-mover]').forEach((b) =>
    b.addEventListener('click', () => {
      dia = fmt.sumarDias(dia, Number(b.getAttribute('data-mover')));
      cargar();
    })
  );
  $('[data-hoy]').addEventListener('click', () => {
    dia = fmt.hoyYmd();
    cargar();
  });
  ui.fecha.addEventListener('change', () => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(ui.fecha.value)) {
      dia = ui.fecha.value;
      cargar();
    }
  });
  cargar();
}

iniciar();
