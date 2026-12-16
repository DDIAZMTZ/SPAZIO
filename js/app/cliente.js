// Pantalla del cliente: reservar (servicio → profesional → día y hora → confirmar) y mis citas.
import { requireRole, salir } from '../lib/guard.js';
import { el, vaciar, mostrarAviso } from '../lib/dom.js';
import * as fmt from '../lib/format.js';
import * as api from '../api/citas.js';

const $ = (sel) => document.querySelector(sel);
const ui = {
  aviso: $('[data-aviso]'),
  categorias: $('[data-categorias]'),
  servicios: $('[data-servicios]'),
  profesionales: $('[data-profesionales]'),
  dias: $('[data-dias]'),
  horas: $('[data-horas]'),
  resumen: $('[data-resumen]'),
  confirmar: $('[data-confirmar]'),
  proximas: $('[data-proximas]'),
  historial: $('[data-historial]'),
  paso: (n) => $(`[data-paso="${n}"]`),
};

const DIAS_VISIBLES = 21;
const estado = { catalogo: [], categoria: null, servicio: null, profesional: null, dia: null, hora: null };

function presionar(contenedor, activo) {
  contenedor.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', String(b === activo)));
}

function mostrarPasosHasta(nombre) {
  const orden = ['servicio', 'profesional', 'fecha', 'confirmar'];
  const hasta = orden.indexOf(nombre);
  orden.forEach((p, i) => {
    ui.paso(p).hidden = i > hasta;
  });
}

// ---------- Paso 1: servicio ----------
function pintarCategorias() {
  const cats = [...new Map(estado.catalogo.map((s) => [s.category_slug, s.category])).entries()];
  if (!cats.some(([slug]) => slug === estado.categoria)) estado.categoria = cats[0]?.[0] ?? null;
  vaciar(ui.categorias).append(
    ...cats.map(([slug, nombre]) => {
      const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(slug === estado.categoria) }, nombre);
      b.addEventListener('click', () => {
        estado.categoria = slug;
        presionar(ui.categorias, b);
        pintarServicios();
      });
      return b;
    })
  );
}

function pintarServicios() {
  const lista = estado.catalogo.filter((s) => s.category_slug === estado.categoria);
  vaciar(ui.servicios).append(
    ...lista.map((s) => {
      const b = el(
        'button',
        { type: 'button', class: 'opcion', 'aria-pressed': String(s.id === estado.servicio?.id) },
        el('strong', {}, s.name),
        el('span', {}, `${fmt.duracion(s.duration_min)} · ${fmt.precio(s.price_cop)}`)
      );
      b.addEventListener('click', () => elegirServicio(s, b));
      return b;
    })
  );
  if (lista.length === 0) ui.servicios.append(el('p', { class: 'vacio' }, 'No hay servicios en esta categoría.'));
}

async function elegirServicio(servicio, boton) {
  presionar(ui.servicios, boton);
  Object.assign(estado, { servicio, profesional: null, dia: null, hora: null });
  mostrarAviso(ui.aviso, 'info', '');
  mostrarPasosHasta('profesional');
  vaciar(ui.profesionales).append(el('p', { class: 'cargando' }, 'Buscando profesionales…'));
  try {
    const pros = await api.profesionales(servicio.id);
    vaciar(ui.profesionales);
    if (!pros?.length) {
      ui.profesionales.append(
        el('p', { class: 'vacio' }, 'Por ahora no hay profesionales con agenda en línea para este servicio. Escríbenos por WhatsApp y te ayudamos.')
      );
      return;
    }
    ui.profesionales.append(
      ...pros.map((p) => {
        const b = el('button', { type: 'button', class: 'opcion', 'aria-pressed': 'false' }, el('strong', {}, p.full_name), el('span', {}, 'Profesional Spazio'));
        b.addEventListener('click', () => elegirProfesional(p, b));
        return b;
      })
    );
    if (pros.length === 1) ui.profesionales.querySelector('button').click();
    ui.paso('profesional').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) {
    vaciar(ui.profesionales);
    mostrarAviso(ui.aviso, 'error', e.message);
  }
}

// ---------- Paso 2: profesional ----------
function elegirProfesional(profesional, boton) {
  presionar(ui.profesionales, boton);
  Object.assign(estado, { profesional, dia: null, hora: null });
  mostrarPasosHasta('fecha');
  const hoy = fmt.hoyYmd();
  vaciar(ui.dias).append(
    ...Array.from({ length: DIAS_VISIBLES }, (_, i) => {
      const ymd = fmt.sumarDias(hoy, i);
      const b = el(
        'button',
        { type: 'button', class: 'dia', 'aria-pressed': 'false', 'aria-label': fmt.fechaLarga(ymd) },
        el('small', {}, i === 0 ? 'Hoy' : fmt.diaCorto(ymd)),
        el('strong', {}, fmt.diaNum(ymd)),
        el('small', {}, fmt.mesCorto(ymd))
      );
      b.addEventListener('click', () => elegirDia(ymd, b));
      return b;
    })
  );
  ui.dias.querySelector('button').click();
}

// ---------- Paso 3: día y hora ----------
async function elegirDia(ymd, boton) {
  presionar(ui.dias, boton);
  Object.assign(estado, { dia: ymd, hora: null });
  mostrarPasosHasta('fecha');
  vaciar(ui.horas).append(el('p', { class: 'cargando' }, 'Buscando horas libres…'));
  try {
    const horas = await api.disponibilidad(estado.servicio.id, estado.profesional.id, ymd);
    if (estado.dia !== ymd) return; // la persona ya eligió otro día
    vaciar(ui.horas);
    if (!horas?.length) {
      ui.horas.append(el('p', { class: 'vacio' }, 'No quedan horas libres este día. Prueba con otro.'));
      return;
    }
    ui.horas.append(
      ...horas.map((iso) => {
        const b = el('button', { type: 'button', class: 'slot', 'aria-pressed': 'false' }, fmt.hora(iso));
        b.addEventListener('click', () => elegirHora(iso, b));
        return b;
      })
    );
  } catch (e) {
    vaciar(ui.horas);
    mostrarAviso(ui.aviso, 'error', e.message);
  }
}

function elegirHora(iso, boton) {
  presionar(ui.horas, boton);
  estado.hora = iso;
  const s = estado.servicio;
  const filas = [
    ['Servicio', s.name],
    ['Profesional', estado.profesional.full_name],
    ['Fecha', fmt.fecha(iso)],
    ['Hora', `${fmt.hora(iso)} (${fmt.duracion(s.duration_min)})`],
    ['Valor', fmt.precio(s.price_cop)],
  ];
  vaciar(ui.resumen).append(...filas.flatMap(([k, val]) => [el('dt', {}, k), el('dd', {}, val)]));
  mostrarPasosHasta('confirmar');
  ui.paso('confirmar').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ---------- Paso 4: confirmar ----------
ui.confirmar.addEventListener('click', async () => {
  if (!estado.servicio || !estado.profesional || !estado.hora) return;
  ui.confirmar.disabled = true;
  try {
    await api.reservar({ serviceId: estado.servicio.id, professionalId: estado.profesional.id, startISO: estado.hora });
    mostrarAviso(ui.aviso, 'ok', `¡Listo! Tu cita de ${estado.servicio.name} quedó confirmada: ${fmt.fechaHora(estado.hora)}`);
    Object.assign(estado, { servicio: null, profesional: null, dia: null, hora: null });
    pintarServicios();
    mostrarPasosHasta('servicio');
    ui.aviso.scrollIntoView({ behavior: 'smooth', block: 'center' });
    cargarCitas();
  } catch (e) {
    mostrarAviso(ui.aviso, 'error', e.message);
    if (e.codigo === 'horario_ocupado' || e.codigo === 'fuera_de_horario') {
      const dia = ui.dias.querySelector('[aria-pressed="true"]');
      if (dia) elegirDia(estado.dia, dia); // vuelve a ofrecer horas libres
    }
  } finally {
    ui.confirmar.disabled = false;
  }
});

// ---------- Mis citas ----------
function tarjetaCita(c) {
  const nodo = el(
    'article',
    { class: 'cita' },
    el('div', { class: 'cita__top' }, el('strong', {}, c.service_name), el('span', { class: `badge badge--${c.status}` }, fmt.ESTADOS[c.status] ?? c.status)),
    el('span', {}, fmt.fechaHora(c.starts_at)),
    el('small', {}, `Con ${c.professional_name}`)
  );
  if (c.can_cancel) {
    const b = el('button', { type: 'button', class: 'btn btn--texto' }, 'Cancelar cita');
    b.addEventListener('click', async () => {
      if (!window.confirm(`¿Cancelar tu cita de ${c.service_name} del ${fmt.fechaHora(c.starts_at)}?`)) return;
      b.disabled = true;
      try {
        await api.cancelar(c.id);
        mostrarAviso(ui.aviso, 'ok', 'Tu cita fue cancelada.');
        cargarCitas();
      } catch (e) {
        b.disabled = false;
        mostrarAviso(ui.aviso, 'error', e.message);
      }
    });
    nodo.append(b);
  }
  return nodo;
}

async function cargarCitas() {
  try {
    const citas = (await api.misCitas()) ?? [];
    const ahora = Date.now();
    const activa = (c) => ['pending', 'confirmed', 'in_service'].includes(c.status) && new Date(c.ends_at).getTime() > ahora;
    const proximas = citas.filter(activa).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    const historial = citas.filter((c) => !activa(c));
    vaciar(ui.proximas).append(...(proximas.length ? proximas.map(tarjetaCita) : [el('p', { class: 'vacio' }, 'No tienes citas próximas.')]));
    vaciar(ui.historial).append(...(historial.length ? historial.map(tarjetaCita) : [el('p', { class: 'vacio' }, 'Aún no hay historial.')]));
  } catch (e) {
    vaciar(ui.proximas).append(el('p', { class: 'vacio' }, e.message));
  }
}

// ---------- Inicio ----------
async function iniciar() {
  const me = await requireRole(['client']);
  if (!me) return;
  document.querySelector('[data-salir]').addEventListener('click', salir);
  document.querySelector('[data-usuario]').textContent = me.full_name;
  document.querySelector('[data-nombre]').textContent = me.full_name.split(' ')[0];
  document.getElementById('contenido').hidden = false;

  estado.categoria = new URLSearchParams(location.search).get('categoria');
  cargarCitas();
  try {
    estado.catalogo = (await api.catalogo()) ?? [];
    pintarCategorias();
    pintarServicios();
  } catch (e) {
    vaciar(ui.servicios);
    mostrarAviso(ui.aviso, 'error', e.message);
  }
}

iniciar();
