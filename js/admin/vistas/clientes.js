// Clientes: quién ha reservado, cuántas veces y cómo contactarlo.
import * as api from '../api.js';
import { el, vaciar, icono, I, boton, vacio, enlaceWaCliente, ventana, campo, mostrarAviso, trabajando, toast } from '../ui.js';
import { nuevaCita } from '../cita.js';
import { fechaLarga, ymdDe, hora, telVisible, hoyYmd } from '../../lib/format.js';
import * as v from '../../lib/validate.js';

const estado = { busqueda: '' };
const normal = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

function editar(c, ctx) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const nombre = el('input', { type: 'text', maxlength: '120', value: c.full_name });
  const dir = el('input', { type: 'text', maxlength: '200', value: c.address || '' });
  const guardar = boton('Guardar', { clase: 'btn' });
  const vent = ventana({
    titulo: 'Editar cliente',
    subtitulo: telVisible(c.phone),
    ancho: 'sm',
    contenido: [aviso, el('div', { class: 'form' }, campo('Nombre completo', nombre), campo('Dirección', dir))],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });
  guardar.addEventListener('click', () => {
    const n = v.nombre(nombre.value);
    if (!v.marcar(nombre, Boolean(n))) return mostrarAviso(aviso, 'error', 'Escribe el nombre completo.');
    return trabajando(guardar, async () => {
      try {
        await api.editarCliente(c.id, { full_name: n, address: dir.value.trim() || null });
        vent.cerrar();
        toast('Cliente actualizado.');
        ctx.recargar();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
}

function csv(filas) {
  const esc = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const lineas = [
    ['Nombre', 'Celular', 'Dirección', 'Citas', 'Última visita', 'Próxima cita', 'Cliente desde'].map(esc).join(','),
    ...filas.map((c) => [c.full_name, c.phone, c.address, c.total, c.ultima ? ymdDe(c.ultima) : '', c.proxima ? ymdDe(c.proxima) : '', ymdDe(c.created_at)].map(esc).join(',')),
  ];
  const a = el('a', { href: URL.createObjectURL(new Blob([`﻿${lineas.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })), download: `clientes-spazio-${hoyYmd()}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
}

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  const filas = await api.clientes();
  if (!silencioso) accion.append(boton('Exportar', { clase: 'btn btn--sm btn--borde', onclick: () => csv(raiz.__filtradas || []) }));

  const buscar = el('input', { type: 'search', placeholder: 'Buscar por nombre, celular o dirección', value: estado.busqueda, 'aria-label': 'Buscar clientes' });
  const resumen = el('p', { class: 'tabla-resumen', 'aria-live': 'polite' });
  const tabla = el('div', { class: 'tabla-cont' });

  function pintar() {
    const q = normal(estado.busqueda);
    const qd = estado.busqueda.replace(/\D/g, '');
    const vis = filas.filter((c) => !q || normal(c.full_name).includes(q) || normal(c.address).includes(q) || (qd.length >= 3 && String(c.phone).includes(qd)));
    raiz.__filtradas = vis;
    resumen.textContent = `${vis.length} ${vis.length === 1 ? 'cliente' : 'clientes'}`;
    if (!vis.length) {
      vaciar(tabla).append(vacio(filas.length ? 'No encontramos clientes con esa búsqueda.' : 'Aún no hay clientes. Aparecerán aquí con su primera reserva.'));
      return;
    }
    const cuerpo = el('tbody');
    for (const c of vis) {
      const wa = enlaceWaCliente(c.phone, `Hola ${String(c.full_name).split(' ')[0]}, te escribimos de Spazio Beauty & Nails.`);
      cuerpo.append(
        el(
          'tr',
          {},
          el('td', { 'data-etq': 'Cliente' }, el('strong', {}, c.full_name), el('span', { class: 'sub' }, `Desde ${fechaLarga(ymdDe(c.created_at)).replace(/^\w+, /, '')}`)),
          el('td', { 'data-etq': 'Celular' }, telVisible(c.phone)),
          el('td', { 'data-etq': 'Dirección' }, c.address || '—'),
          el('td', { 'data-etq': 'Citas', class: 'num' }, String(c.total)),
          el('td', { 'data-etq': 'Última visita' }, c.ultima ? fechaLarga(ymdDe(c.ultima)) : '—'),
          el('td', { 'data-etq': 'Próxima cita' }, c.proxima ? `${fechaLarga(ymdDe(c.proxima))}, ${hora(c.proxima)}` : '—'),
          el(
            'td',
            { class: 'tabla__acciones' },
            wa ? el('a', { class: 'icon-btn icon-btn--wa', href: wa, target: '_blank', rel: 'noopener', title: 'WhatsApp', 'aria-label': `WhatsApp a ${c.full_name}` }, icono(I.wa)) : null,
            boton('', { clase: 'icon-btn', ico: I.editar, titulo: 'Editar cliente', onclick: () => editar(c, ctx) }),
            boton('Agendar', { clase: 'btn btn--sm btn--borde', onclick: () => nuevaCita(ctx, { nombre: c.full_name, telefono: c.phone, direccion: c.address }) })
          )
        )
      );
    }
    vaciar(tabla).append(
      el(
        'table',
        { class: 'tabla' },
        el('thead', {}, el('tr', {}, ['Cliente', 'Celular', 'Dirección', 'Citas', 'Última visita', 'Próxima cita', ''].map((t) => el('th', { scope: 'col' }, t)))),
        cuerpo
      )
    );
  }

  let t = null;
  buscar.addEventListener('input', () => {
    window.clearTimeout(t);
    t = window.setTimeout(() => {
      estado.busqueda = buscar.value;
      pintar();
    }, 150);
  });

  vaciar(raiz).append(el('section', { class: 'tarjeta' }, el('div', { class: 'filtros' }, el('div', { class: 'buscar' }, icono(I.buscar), buscar), resumen), tabla));
  pintar();
}
