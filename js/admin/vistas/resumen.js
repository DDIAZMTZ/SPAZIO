// Resumen: lo que hay que hacer hoy y las reservas por confirmar.
import * as api from '../api.js';
import { el, vaciar, icono, I, badge, boton, vacio, enlaceWaCliente, trabajando, toast } from '../ui.js';
import { abrirCita, cambiar, mensajeWa, nuevaCita } from '../cita.js';
import { hora, fechaLarga, ymdDe, hoyYmd, sumarDias, inicioDia, precio, telVisible, diaCorto, diaNum, mesCorto, nombrePropio } from '../../lib/format.js';

const fNum = new Intl.NumberFormat('es-CO');

function saludo() {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

function kpi(etiqueta, valor, nota, clase = '') {
  return el('div', { class: `kpi ${clase}` }, el('p', { class: 'kpi__etq' }, etiqueta), el('p', { class: 'kpi__valor' }, valor), nota ? el('p', { class: 'kpi__nota' }, nota) : null);
}

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  const gestiona = ctx.rol === 'admin' || ctx.rol === 'reception';
  if (!silencioso && gestiona) {
    accion.append(boton('Nueva cita', { clase: 'btn btn--sm', ico: I.mas, onclick: () => nuevaCita(ctx) }));
  }
  const hoy = hoyYmd();
  const filas = await api.agenda(inicioDia(hoy), inicioDia(sumarDias(hoy, 90)));
  const ahora = new Date();
  const activas = filas.filter((c) => c.status !== 'cancelled');
  const deHoy = activas.filter((c) => ymdDe(c.starts_at) === hoy);
  const pendientes = filas.filter((c) => c.status === 'pending' && new Date(c.ends_at) > ahora);
  const semana = activas.filter((c) => ymdDe(c.starts_at) < sumarDias(hoy, 7));
  const ingresos = deHoy.filter((c) => c.status !== 'no_show').reduce((t, c) => t + (c.price_cop || 0), 0);
  const restantes = deHoy.filter((c) => new Date(c.starts_at) > ahora && ['pending', 'confirmed'].includes(c.status));

  const kpis = el(
    'div',
    { class: 'kpis' },
    kpi('Citas hoy', String(deHoy.length), restantes.length ? `${restantes.length} por atender` : deHoy.length ? 'Todas atendidas' : 'Día libre'),
    gestiona ? kpi('Por confirmar', String(pendientes.length), pendientes.length ? 'Esperando respuesta' : 'Todo al día', pendientes.length ? 'kpi--alerta' : '') : null,
    kpi('Próximos 7 días', String(semana.length), 'Citas activas'),
    ctx.rol === 'admin' ? kpi('Estimado de hoy', ingresos ? `$ ${fNum.format(ingresos)}` : '—', 'Según el catálogo', 'kpi--dinero') : null
  );

  // Por confirmar
  const listaPend = el('div', { class: 'lista-tarjetas' });
  if (gestiona) {
    if (!pendientes.length) listaPend.append(vacio('No hay reservas por confirmar. Las nuevas aparecerán aquí al instante.'));
    for (const c of pendientes.slice(0, 12)) {
      const confirmarBtn = boton('Confirmar', {
        clase: 'btn btn--sm',
        ico: I.ok,
        onclick: () =>
          trabajando(confirmarBtn, async () => {
            try {
              await cambiar(c, 'confirmed', ctx.recargar);
            } catch (err) {
              toast(err.message, 'error');
            }
          }),
      });
      const wa = enlaceWaCliente(c.customer_phone, mensajeWa(c, 'confirmar'));
      listaPend.append(
        el(
          'article',
          { class: 'pend' },
          el(
            'button',
            { type: 'button', class: 'pend__fecha', onclick: () => abrirCita(c, ctx), 'aria-label': `Ver cita de ${nombrePropio(c.customer_name)}` },
            el('span', { class: 'pend__dia' }, diaCorto(ymdDe(c.starts_at))),
            el('strong', {}, diaNum(ymdDe(c.starts_at))),
            el('span', { class: 'pend__dia' }, mesCorto(ymdDe(c.starts_at)))
          ),
          el(
            'div',
            { class: 'pend__info' },
            el('p', { class: 'pend__nombre' }, nombrePropio(c.customer_name)),
            el('p', {}, `${c.service_name} · ${hora(c.starts_at)}`),
            el('p', { class: 'pend__tel' }, telVisible(c.customer_phone), c.customer_address ? ` · ${c.customer_address}` : '')
          ),
          el(
            'div',
            { class: 'pend__acciones' },
            wa ? el('a', { class: 'icon-btn icon-btn--wa', href: wa, target: '_blank', rel: 'noopener', title: 'Escribir por WhatsApp', 'aria-label': `WhatsApp a ${nombrePropio(c.customer_name)}` }, icono(I.wa)) : null,
            boton('', { clase: 'icon-btn', ico: I.der, titulo: 'Ver detalle', onclick: () => abrirCita(c, ctx) }),
            confirmarBtn
          )
        )
      );
    }
    if (pendientes.length > 12) listaPend.append(el('a', { class: 'btn btn--texto', href: '#reservas' }, `Ver las ${pendientes.length} reservas por confirmar`));
  }

  // Hoy
  const listaHoy = el('ol', { class: 'linea' });
  if (!deHoy.length) listaHoy.append(el('li', {}, vacio('No hay citas para hoy.')));
  for (const c of deHoy) {
    const pasada = new Date(c.ends_at) < ahora;
    listaHoy.append(
      el(
        'li',
        { class: `linea__item${pasada ? ' is-pasada' : ''}` },
        el(
          'button',
          { type: 'button', class: 'linea__btn', onclick: () => abrirCita(c, ctx) },
          el('span', { class: 'linea__hora' }, hora(c.starts_at)),
          el('span', { class: 'linea__txt' }, el('strong', {}, nombrePropio(c.customer_name)), el('span', {}, `${c.service_name} · ${c.professional_name}`)),
          badge(c.status)
        )
      )
    );
  }

  vaciar(raiz).append(
    el('div', { class: 'saludo' }, el('h2', {}, `${saludo()}, ${String(ctx.perfil.full_name).split(' ')[0]}`), el('p', {}, fechaLarga(hoy))),
    kpis,
    el(
      'div',
      { class: `rejilla-resumen${gestiona ? '' : ' rejilla-resumen--una'}` },
      gestiona
        ? el(
            'section',
            { class: 'tarjeta' },
            el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Por confirmar'), pendientes.length ? el('span', { class: 'cuenta' }, String(pendientes.length)) : null),
            listaPend
          )
        : null,
      el(
        'section',
        { class: 'tarjeta' },
        el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Agenda de hoy'), el('a', { class: 'btn btn--texto', href: '#agenda' }, 'Ver agenda')),
        listaHoy
      )
    ),
    ctx.rol === 'admin' && filas.length
      ? el('p', { class: 'nota-pie' }, `Ingresos estimados: suma de los precios del catálogo de las citas de hoy (sin cancelaciones ni inasistencias). Precio en 0 = ${precio(0).toLowerCase()}.`)
      : null
  );
}
