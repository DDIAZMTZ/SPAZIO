// Reservas: por confirmar, próximas e historial, agrupadas por día, con ingresos (solo administración),
// búsqueda y exportación.
import * as api from '../api.js';
import { el, vaciar, icono, I, badge, boton, vacio, enlaceWaCliente, trabajando, toast } from '../ui.js';
import { abrirCita, cambiar, mensajeWa, nuevaCita } from '../cita.js';
import { hora, ymdDe, hoyYmd, sumarDias, inicioDia, telVisible, diaCorto, diaNum, mesCorto, fechaLarga, ESTADOS, precio } from '../../lib/format.js';

const estado = { pestana: 'pendientes', busqueda: '', filtro: '', dia: '' };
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
            estado.dia = '';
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

  const resumen = el('p', { class: 'tabla-resumen', 'aria-live': 'polite' });
  const listaDias = el('nav', { class: 'dias-lista', 'aria-label': 'Días con reservas' });
  const detalle = el('div', { class: 'dias-detalle' });
  const verIngresos = ctx.rol === 'admin'; // según la arquitectura, los ingresos son solo de administración
  const modIngresos = el('section', { class: 'tarjeta ingresos', 'aria-labelledby': 'ing-titulo', hidden: !verIngresos });

  const fNum = new Intl.NumberFormat('es-CO');
  const pesos = (n) => `$ ${fNum.format(n)}`;
  const etiquetaDia = (ymd) => (ymd === hoy ? 'Hoy' : ymd === sumarDias(hoy, 1) ? 'Mañana' : ymd === sumarDias(hoy, -1) ? 'Ayer' : null);
  const PLURAL = { pending: ['por confirmar', 'por confirmar'], confirmed: ['confirmada', 'confirmadas'], in_service: ['en servicio', 'en servicio'], completed: ['atendida', 'atendidas'], cancelled: ['cancelada', 'canceladas'], no_show: ['no asistió', 'no asistieron'] };

  // Ingresos de un grupo de citas, con el precio guardado al reservar
  function ingresos(citas) {
    const r = { atendido: 0, porAtender: 0, perdido: 0, sinPrecio: 0, nAtendidas: 0, nPorAtender: 0, nPerdidas: 0 };
    for (const c of citas) {
      const v = Number(c.price_cop) || 0;
      if (!v && !['cancelled', 'no_show'].includes(c.status)) r.sinPrecio++;
      if (c.status === 'completed') (r.atendido += v), r.nAtendidas++;
      else if (['pending', 'confirmed', 'in_service'].includes(c.status)) (r.porAtender += v), r.nPorAtender++;
      else (r.perdido += v), r.nPerdidas++;
    }
    r.previsto = r.atendido + r.porAtender;
    return r;
  }

  function conteos(citas) {
    const n = {};
    for (const c of citas) n[c.status] = (n[c.status] || 0) + 1;
    return n;
  }

  function pintarIngresos(citas, ymd) {
    if (!verIngresos) return;
    const r = ingresos(citas);
    const dato = (etq, valor, nota, clase = '') =>
      el('div', { class: `ingreso ${clase}` }, el('p', { class: 'ingreso__etq' }, etq), el('p', { class: 'ingreso__valor' }, valor), el('p', { class: 'ingreso__nota' }, nota));
    const cita = (n) => `${n} ${n === 1 ? 'cita' : 'citas'}`;
    vaciar(modIngresos).append(
      ...[el(
        'header',
        { class: 'tarjeta__cabeza' },
        el('h2', { id: 'ing-titulo' }, 'Ingresos'),
        el('p', { class: 'sub' }, ymd ? `${etiquetaDia(ymd) ? `${etiquetaDia(ymd)}, ` : ''}${fechaLarga(ymd)}` : `${PESTANAS.find(([id]) => id === estado.pestana)[1]} · todos los días`)
      ),
      el(
        'div',
        { class: 'ingresos__grid' },
        dato('Previsto', pesos(r.previsto), `${cita(r.nAtendidas + r.nPorAtender)} ${r.nAtendidas + r.nPorAtender === 1 ? 'activa o atendida' : 'activas o atendidas'}`, 'ingreso--total'),
        dato('Atendido', pesos(r.atendido), cita(r.nAtendidas)),
        dato('Por atender', pesos(r.porAtender), cita(r.nPorAtender)),
        dato('Perdido', pesos(r.perdido), `${cita(r.nPerdidas)} ${r.nPerdidas === 1 ? 'cancelada o sin asistir' : 'canceladas o sin asistir'}`, r.perdido ? 'ingreso--perdido' : '')
      ),
      r.sinPrecio
        ? el('p', { class: 'ayuda' }, `${cita(r.sinPrecio)} con «Valor en el salón» no ${r.sinPrecio === 1 ? 'suma' : 'suman'}: ponle precio al servicio en Servicios y precios para verlo aquí.`)
        : null,
    ].filter(Boolean));
  }

  function filaCita(c) {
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
    return el(
      'tr',
      { class: `fila fila--${c.status}`, tabindex: '0', onclick: () => abrirCita(c, ctx), onkeydown: (e) => e.key === 'Enter' && abrirCita(c, ctx) },
      el('td', { 'data-etq': 'Hora' }, el('strong', { class: 'celda-hora' }, hora(c.starts_at)), el('span', { class: 'sub' }, `hasta ${hora(c.ends_at)}`)),
      el('td', { 'data-etq': 'Cliente' }, el('strong', {}, c.customer_name), el('span', { class: 'sub' }, telVisible(c.customer_phone))),
      el('td', { 'data-etq': 'Servicio' }, c.service_name, el('span', { class: 'sub' }, c.professional_name)),
      el('td', { 'data-etq': 'Estado' }, badge(c.status), el('span', { class: 'sub' }, `${c.source === 'salon' ? 'En el salón' : 'Web'} · `, el('span', { class: 'codigo' }, c.code))),
      el('td', { 'data-etq': 'Precio', class: 'precio' }, c.price_cop !== null && c.price_cop !== undefined ? precio(c.price_cop) : '—'),
      acciones
    );
  }

  // Bloque de un día: encabezado con el conteo por estado (y su ingreso) y la tabla de sus citas
  function bloqueDia(ymd, citas) {
    const n = conteos(citas);
    const chips = Object.keys(ESTADOS)
      .filter((k) => n[k])
      .map((k) => el('span', { class: `chip-estado chip-estado--${k}` }, `${n[k]} ${PLURAL[k][n[k] === 1 ? 0 : 1]}`));
    const r = verIngresos ? ingresos(citas) : null;
    return el(
      'section',
      { class: 'dia-bloque', 'aria-label': fechaLarga(ymd) },
      el(
        'header',
        { class: 'dia-bloque__cabeza' },
        el(
          'div',
          {},
          el('h3', {}, etiquetaDia(ymd) ? el('span', { class: 'dia-bloque__rel' }, etiquetaDia(ymd)) : null, fechaLarga(ymd)),
          el('p', { class: 'dia-bloque__chips' }, el('strong', {}, `${citas.length} ${citas.length === 1 ? 'reserva' : 'reservas'}`), chips)
        ),
        r ? el('p', { class: 'dia-bloque__ingreso' }, el('span', {}, 'Previsto'), el('strong', {}, pesos(r.previsto))) : null
      ),
      el(
        'div',
        { class: 'tabla-cont' },
        el(
          'table',
          { class: 'tabla' },
          el('thead', {}, el('tr', {}, ['Hora', 'Cliente', 'Servicio', 'Estado', 'Precio', ''].map((t) => el('th', { scope: 'col' }, t)))),
          el('tbody', {}, citas.map(filaCita))
        )
      )
    );
  }

  function pintar() {
    const q = normal(estado.busqueda);
    const qd = estado.busqueda.replace(/\D/g, '');
    const vis = filas.filter((c) => {
      if (estado.filtro && c.status !== estado.filtro) return false;
      if (!q) return true;
      return normal(c.customer_name).includes(q) || normal(c.code).includes(q) || (qd.length >= 3 && String(c.customer_phone).includes(qd)) || normal(c.service_name).includes(q);
    });

    // Agrupar por día conservando el orden (próximas: ascendente; historial: descendente)
    const dias = new Map();
    for (const c of vis) {
      const ymd = ymdDe(c.starts_at);
      if (!dias.has(ymd)) dias.set(ymd, []);
      dias.get(ymd).push(c);
    }
    if (estado.dia && !dias.has(estado.dia)) estado.dia = '';
    const elegidas = estado.dia ? dias.get(estado.dia) : vis;
    raiz.__filtradas = elegidas;
    resumen.textContent = `${vis.length} ${vis.length === 1 ? 'reserva' : 'reservas'} en ${dias.size} ${dias.size === 1 ? 'día' : 'días'}`;
    pintarIngresos(elegidas, estado.dia);

    // Lista de días
    const elegir = (ymd) => {
      estado.dia = ymd;
      pintar();
      detalle.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    vaciar(listaDias).append(
      el(
        'button',
        { type: 'button', class: 'dia-item dia-item--todos', 'aria-pressed': String(!estado.dia), onclick: () => elegir('') },
        el('span', { class: 'dia-item__txt' }, el('strong', {}, 'Todos los días'), el('span', {}, `${vis.length} ${vis.length === 1 ? 'reserva' : 'reservas'}`))
      ),
      ...[...dias].map(([ymd, citas]) => {
        const n = conteos(citas);
        const pend = n.pending || 0;
        const activas = citas.filter((c) => !['cancelled', 'no_show'].includes(c.status)).length;
        return el(
          'button',
          { type: 'button', class: `dia-item${ymd === hoy ? ' dia-item--hoy' : ''}`, 'aria-pressed': String(estado.dia === ymd), onclick: () => elegir(ymd) },
          el('span', { class: 'dia-item__fecha', 'aria-hidden': 'true' }, el('span', {}, diaCorto(ymd)), el('strong', {}, diaNum(ymd)), el('span', {}, mesCorto(ymd))),
          el(
            'span',
            { class: 'dia-item__txt' },
            el('strong', {}, etiquetaDia(ymd) || fechaLarga(ymd).split(',')[0].replace(/^./, (x) => x.toUpperCase())),
            el('span', {}, `${citas.length} ${citas.length === 1 ? 'reserva' : 'reservas'}${activas !== citas.length ? ` · ${activas} activas` : ''}`),
            verIngresos ? el('span', { class: 'dia-item__plata' }, pesos(ingresos(citas).previsto)) : null
          ),
          pend ? el('span', { class: 'dia-item__pend', title: `${pend} por confirmar` }, String(pend)) : null
        );
      })
    );

    // Detalle
    vaciar(detalle);
    if (!vis.length) {
      listaDias.hidden = true;
      detalle.append(el('section', { class: 'tarjeta' }, vacio(estado.pestana === 'pendientes' && !q ? 'No hay reservas por confirmar. ¡Todo al día!' : 'No encontramos reservas con esos filtros.')));
      return;
    }
    listaDias.hidden = false;
    const mostrar = estado.dia ? [[estado.dia, dias.get(estado.dia)]] : [...dias];
    detalle.append(...mostrar.map(([ymd, citas]) => bloqueDia(ymd, citas)));
  }

  let tBusca = null;
  buscar.addEventListener('input', () => {
    window.clearTimeout(tBusca);
    tBusca = window.setTimeout(() => {
      estado.busqueda = buscar.value;
      pintar();
    }, 150);
  });
  filtro?.addEventListener('change', () => {
    estado.filtro = filtro.value;
    pintar();
  });

  vaciar(raiz).append(
    tabs,
    el('section', { class: 'tarjeta tarjeta--filtros' }, el('div', { class: 'filtros' }, el('div', { class: 'buscar' }, icono(I.buscar), buscar), filtro, resumen)),
    modIngresos,
    el('div', { class: 'dias-layout' }, listaDias, detalle)
  );
  pintar();
}
