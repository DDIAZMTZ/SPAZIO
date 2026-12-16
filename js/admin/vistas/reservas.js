// Reservas: por confirmar, próximas e historial, con búsqueda y exportación.
import * as api from '../api.js';
import { el, vaciar, icono, I, badge, boton, vacio, enlaceWaCliente, trabajando, toast } from '../ui.js';
import { abrirCita, cambiar, mensajeWa, nuevaCita } from '../cita.js';
import { hora, ymdDe, hoyYmd, sumarDias, inicioDia, telVisible, diaCorto, diaNum, mesCorto, ESTADOS, precio } from '../../lib/format.js';

const estado = { pestana: 'pendientes', busqueda: '', filtro: '' };
const PESTANAS = [
  ['pendientes', 'Por confirmar'],
  ['proximas', 'Próximas'],
  ['historial', 'Historial (90 días)'],
];

const normal = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

function csv(filas) {
  const esc = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const cab = ['Código', 'Fecha', 'Hora', 'Cliente', 'Celular', 'Dirección', 'Servicio', 'Profesional', 'Estado', 'Precio', 'Origen', 'Notas'];
  const cuerpo = filas.map((c) =>
    [c.code, ymdDe(c.starts_at), hora(c.starts_at), c.customer_name, c.customer_phone, c.customer_address, c.service_name, c.professional_name, ESTADOS[c.status], c.price_cop ?? '', c.source === 'salon' ? 'Salón' : 'Web', c.notes]
      .map(esc)
      .join(',')
  );
  const blob = new Blob([`﻿${[cab.map(esc).join(','), ...cuerpo].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `reservas-spazio-${hoyYmd()}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
}

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  const gestiona = ctx.rol === 'admin' || ctx.rol === 'reception';
  if (!gestiona && estado.pestana === 'pendientes') estado.pestana = 'proximas';
  const hoy = hoyYmd();
  const ahora = new Date();
  const rango =
    estado.pestana === 'historial'
      ? [inicioDia(sumarDias(hoy, -90)), new Date(ahora.getTime() + 60000).toISOString()]
      : [inicioDia(sumarDias(hoy, -1)), inicioDia(sumarDias(hoy, 90))];
  const todas = await api.agenda(...rango);

  let filas;
  if (estado.pestana === 'pendientes') filas = todas.filter((c) => c.status === 'pending' && new Date(c.ends_at) > ahora);
  else if (estado.pestana === 'proximas') filas = todas.filter((c) => new Date(c.ends_at) > ahora);
  else filas = todas.filter((c) => new Date(c.starts_at) <= ahora).reverse();
  const pendientesTotal = todas.filter((c) => c.status === 'pending' && new Date(c.ends_at) > ahora).length;

  if (!silencioso) {
    accion.append(
      boton('Exportar', { clase: 'btn btn--sm btn--borde', onclick: () => csv(raiz.__filtradas || []) }),
      gestiona ? boton('Nueva cita', { clase: 'btn btn--sm', ico: I.mas, onclick: () => nuevaCita(ctx) }) : null
    );
  }

  const tabs = el(
    'div',
    { class: 'pestanas', role: 'tablist', 'aria-label': 'Tipo de reservas' },
    PESTANAS.filter(([id]) => gestiona || id !== 'pendientes').map(([id, texto]) =>
      el(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(estado.pestana === id),
          onclick: () => {
            estado.pestana = id;
            estado.filtro = '';
            render(raiz, ctx, { silencioso: true });
          },
        },
        texto,
        id === 'pendientes' && pendientesTotal ? el('span', { class: 'cuenta' }, String(pendientesTotal)) : null
      )
    )
  );

  const buscar = el('input', { type: 'search', placeholder: 'Buscar por nombre, celular o código', value: estado.busqueda, 'aria-label': 'Buscar reservas' });
  const filtro =
    estado.pestana !== 'pendientes'
      ? el(
          'select',
          { 'aria-label': 'Estado' },
          el('option', { value: '' }, 'Todos los estados'),
          Object.entries(ESTADOS).map(([k, t]) => el('option', { value: k, selected: estado.filtro === k }, t))
        )
      : null;

  const tabla = el('div', { class: 'tabla-cont' });
  const resumen = el('p', { class: 'tabla-resumen', 'aria-live': 'polite' });

  function pintarTabla() {
    const q = normal(estado.busqueda);
    const qd = estado.busqueda.replace(/\D/g, '');
    const vis = filas.filter((c) => {
      if (estado.filtro && c.status !== estado.filtro) return false;
      if (!q) return true;
      return normal(c.customer_name).includes(q) || normal(c.code).includes(q) || (qd.length >= 3 && String(c.customer_phone).includes(qd)) || normal(c.service_name).includes(q);
    });
    raiz.__filtradas = vis;
    resumen.textContent = `${vis.length} ${vis.length === 1 ? 'reserva' : 'reservas'}`;
    if (!vis.length) {
      vaciar(tabla).append(
        vacio(estado.pestana === 'pendientes' && !q ? 'No hay reservas por confirmar. ¡Todo al día!' : 'No encontramos reservas con esos filtros.')
      );
      return;
    }
    const cuerpo = el('tbody');
    for (const c of vis) {
      const ymd = ymdDe(c.starts_at);
      const acciones = el('td', { class: 'tabla__acciones' });
      if (c.status === 'pending' && gestiona) {
        const b = boton('Confirmar', {
          clase: 'btn btn--sm',
          onclick: (e) => {
            e.stopPropagation();
            trabajando(b, async () => {
              try {
                await cambiar(c, 'confirmed', ctx.recargar);
              } catch (err) {
                toast(err.message, 'error');
              }
            });
          },
        });
        acciones.append(b);
      }
      const wa = enlaceWaCliente(c.customer_phone, mensajeWa(c, c.status === 'pending' ? 'confirmar' : 'otro'));
      if (wa) acciones.append(el('a', { class: 'icon-btn icon-btn--wa', href: wa, target: '_blank', rel: 'noopener', title: 'WhatsApp', 'aria-label': `WhatsApp a ${c.customer_name}`, onclick: (e) => e.stopPropagation() }, icono(I.wa)));
      acciones.append(boton('', { clase: 'icon-btn', ico: I.der, titulo: 'Ver detalle', onclick: (e) => (e.stopPropagation(), abrirCita(c, ctx)) }));

      cuerpo.append(
        el(
          'tr',
          { class: `fila fila--${c.status}`, tabindex: '0', onclick: () => abrirCita(c, ctx), onkeydown: (e) => e.key === 'Enter' && abrirCita(c, ctx) },
          el(
            'td',
            { 'data-etq': 'Fecha' },
            el('div', { class: 'celda-fecha' }, el('span', { class: 'celda-fecha__dia' }, `${diaCorto(ymd)} ${diaNum(ymd)} ${mesCorto(ymd)}`), el('strong', {}, hora(c.starts_at)))
          ),
          el('td', { 'data-etq': 'Cliente' }, el('strong', {}, c.customer_name), el('span', { class: 'sub' }, telVisible(c.customer_phone))),
          el('td', { 'data-etq': 'Servicio' }, c.service_name, el('span', { class: 'sub' }, c.professional_name)),
          el('td', { 'data-etq': 'Estado' }, badge(c.status), c.source === 'salon' ? el('span', { class: 'sub' }, 'En el salón') : el('span', { class: 'sub' }, 'Web')),
          el('td', { 'data-etq': 'Código', class: 'codigo' }, c.code),
          c.price_cop !== null && c.price_cop !== undefined ? el('td', { 'data-etq': 'Precio', class: 'precio' }, precio(c.price_cop)) : el('td', { class: 'precio' }, '—'),
          acciones
        )
      );
    }
    vaciar(tabla).append(
      el(
        'table',
        { class: 'tabla' },
        el('thead', {}, el('tr', {}, ['Fecha', 'Cliente', 'Servicio', 'Estado', 'Código', 'Precio', ''].map((t) => el('th', { scope: 'col' }, t)))),
        cuerpo
      )
    );
  }

  let tBusca = null;
  buscar.addEventListener('input', () => {
    window.clearTimeout(tBusca);
    tBusca = window.setTimeout(() => {
      estado.busqueda = buscar.value;
      pintarTabla();
    }, 150);
  });
  filtro?.addEventListener('change', () => {
    estado.filtro = filtro.value;
    pintarTabla();
  });

  vaciar(raiz).append(
    tabs,
    el(
      'section',
      { class: 'tarjeta' },
      el('div', { class: 'filtros' }, el('div', { class: 'buscar' }, icono(I.buscar), buscar), filtro, resumen),
      tabla
    )
  );
  pintarTabla();
}
