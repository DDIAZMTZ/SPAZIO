// Agenda del día: una columna por profesional sobre una línea de tiempo.
import * as api from '../api.js';
import { el, vaciar, icono, I, boton, parseRango } from '../ui.js';
import { abrirCita, nuevaCita } from '../cita.js';
import { hora, fechaLarga, hoyYmd, sumarDias, inicioDia, diaSemana, ESTADOS } from '../../lib/format.js';

const PX_MIN = 1.6; // alto de cada minuto
const estado = { dia: null, pro: '', canceladas: false };

const minutosDe = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
const minDelDia = (iso, ymd) => (new Date(iso) - new Date(inicioDia(ymd))) / 60000;
const etiquetaHora = (min) => {
  const h = Math.floor(min / 60);
  const sufijo = h < 12 ? 'a. m.' : 'p. m.';
  return `${((h + 11) % 12) + 1} ${sufijo}`;
};

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  const gestiona = ctx.rol === 'admin' || ctx.rol === 'reception';
  estado.dia ??= hoyYmd();
  if (!silencioso && gestiona) {
    accion.append(boton('Nueva cita', { clase: 'btn btn--sm', ico: I.mas, onclick: () => nuevaCita(ctx, { ymd: estado.dia }) }));
  }

  const [citas, cierres] = await Promise.all([
    api.agenda(inicioDia(estado.dia), inicioDia(sumarDias(estado.dia, 1))),
    gestiona || ctx.rol === 'professional' ? api.todosLosCierres().catch(() => []) : [],
  ]);

  // Horas visibles: horario del salón ese día, ampliado si hay citas por fuera
  const h = ctx.horarioSalon.find((x) => Number(x.weekday) === diaSemana(estado.dia));
  let desde = h ? minutosDe(h.opens) : 8 * 60;
  let hasta = h ? minutosDe(h.closes) : 19 * 60;
  for (const c of citas) {
    desde = Math.min(desde, Math.floor(minDelDia(c.starts_at, estado.dia) / 60) * 60);
    hasta = Math.max(hasta, Math.ceil(minDelDia(c.ends_at, estado.dia) / 60) * 60);
  }
  desde = Math.max(0, Math.floor(desde / 60) * 60);
  hasta = Math.min(24 * 60, Math.ceil(hasta / 60) * 60);

  const visibles = citas.filter((c) => estado.canceladas || c.status !== 'cancelled');
  const delDia = cierres
    .map((t) => ({ ...t, r: parseRango(t.during) }))
    .filter((t) => t.r && new Date(t.r.desde) < new Date(inicioDia(sumarDias(estado.dia, 1))) && new Date(t.r.hasta) > new Date(inicioDia(estado.dia)));

  // Columnas: profesionales activos (o con citas ese día)
  let pros = ctx.profesionales.filter((p) => p.active || citas.some((c) => c.professional_id === p.id));
  if (ctx.rol === 'professional') {
    const ids = new Set(citas.map((c) => c.professional_id));
    pros = pros.filter((p) => ids.has(p.id) || p.profile_id === ctx.perfil.id);
  }
  if (estado.pro) pros = pros.filter((p) => p.id === estado.pro);

  // Barra de fecha
  const irDia = (ymd) => {
    estado.dia = ymd;
    render(raiz, ctx, { silencioso: true });
  };
  const fecha = el('input', { type: 'date', value: estado.dia, 'aria-label': 'Ir a la fecha', onchange: (e) => e.target.value && irDia(e.target.value) });
  const filtroPro =
    ctx.profesionales.length > 1 && ctx.rol !== 'professional'
      ? el(
          'select',
          { 'aria-label': 'Profesional', onchange: (e) => ((estado.pro = e.target.value), render(raiz, ctx, { silencioso: true })) },
          el('option', { value: '' }, 'Todo el equipo'),
          ctx.profesionales.filter((p) => p.active).map((p) => el('option', { value: p.id, selected: estado.pro === p.id }, p.full_name))
        )
      : null;
  const chkCanc = el('input', { type: 'checkbox', checked: estado.canceladas, onchange: (e) => ((estado.canceladas = e.target.checked), render(raiz, ctx, { silencioso: true })) });

  const activas = citas.filter((c) => c.status !== 'cancelled');
  const barra = el(
    'div',
    { class: 'agenda-barra' },
    el(
      'div',
      { class: 'agenda-barra__nav' },
      boton('', { clase: 'icon-btn', ico: I.izq, titulo: 'Día anterior', onclick: () => irDia(sumarDias(estado.dia, -1)) }),
      boton('Hoy', { clase: 'btn btn--sm btn--borde', onclick: () => irDia(hoyYmd()), disabled: estado.dia === hoyYmd() }),
      boton('', { clase: 'icon-btn', ico: I.der, titulo: 'Día siguiente', onclick: () => irDia(sumarDias(estado.dia, 1)) }),
      el('div', { class: 'agenda-barra__fecha' }, el('h2', {}, fechaLarga(estado.dia)), el('p', {}, `${activas.length} ${activas.length === 1 ? 'cita' : 'citas'}${h ? '' : ' · salón cerrado'}`))
    ),
    el('div', { class: 'agenda-barra__filtros' }, fecha, filtroPro, el('label', { class: 'check check--mini' }, chkCanc, el('span', {}, 'Ver canceladas')))
  );

  // Rejilla
  const altura = (hasta - desde) * PX_MIN;
  const horas = el('div', { class: 'rejilla__horas', 'aria-hidden': 'true' });
  for (let m = desde; m <= hasta; m += 60) {
    const e = el('span', {}, etiquetaHora(m));
    e.style.top = `${(m - desde) * PX_MIN}px`;
    horas.append(e);
  }
  horas.style.height = `${altura}px`;

  const columnas = pros.map((p, i) => {
    const col = el('div', { class: 'rejilla__col', role: 'list', 'aria-label': `Citas de ${p.full_name}` });
    col.style.height = `${altura}px`;
    for (const t of delDia.filter((t) => !t.professional_id || t.professional_id === p.id)) {
      const ini = Math.max(desde, minDelDia(t.r.desde, estado.dia));
      const fin = Math.min(hasta, minDelDia(t.r.hasta, estado.dia));
      if (fin <= ini) continue;
      const b = el('div', { class: 'bloqueo' }, el('span', {}, t.reason || 'Bloqueado'));
      b.style.top = `${(ini - desde) * PX_MIN}px`;
      b.style.height = `${(fin - ini) * PX_MIN}px`;
      col.append(b);
    }
    for (const c of visibles.filter((c) => c.professional_id === p.id)) {
      const ini = minDelDia(c.starts_at, estado.dia);
      const fin = minDelDia(c.ends_at, estado.dia);
      const alto = (fin - ini) * PX_MIN;
      const t = el(
        'button',
        { type: 'button', role: 'listitem', class: `turno turno--${c.status}${alto < 56 ? ' turno--corto' : ''}`, onclick: () => abrirCita(c, ctx), 'aria-label': `${hora(c.starts_at)}, ${c.customer_name}, ${c.service_name}, ${ESTADOS[c.status]}` },
        el('span', { class: 'turno__hora' }, `${hora(c.starts_at)} – ${hora(c.ends_at)}`),
        el('strong', { class: 'turno__nombre' }, c.customer_name),
        el('span', { class: 'turno__serv' }, c.service_name),
        c.status === 'pending' ? el('span', { class: 'turno__marca' }, 'Por confirmar') : null
      );
      t.style.top = `${(ini - desde) * PX_MIN}px`;
      t.style.height = `${Math.max(alto, 26)}px`;
      col.append(t);
    }
    const nombre = el('p', { class: 'rejilla__nombre' }, p.full_name);
    nombre.style.gridColumn = String(i + 2);
    col.style.gridColumn = String(i + 2);
    return el('div', { class: 'rejilla__pro' }, nombre, col);
  });

  const rejilla = el('div', { class: 'rejilla' }, el('div', { class: 'rejilla__esquina' }), horas, ...columnas);
  rejilla.style.setProperty('--cols', String(Math.max(columnas.length, 1)));
  // Líneas de cada hora
  rejilla.style.setProperty('--hora-px', `${60 * PX_MIN}px`);

  // Línea de "ahora" en cada columna
  if (estado.dia === hoyYmd()) {
    const m = minDelDia(new Date().toISOString(), estado.dia);
    if (m > desde && m < hasta) {
      rejilla.querySelectorAll('.rejilla__col').forEach((col) => {
        const linea = el('div', { class: 'ahora', 'aria-hidden': 'true' });
        linea.style.top = `${(m - desde) * PX_MIN}px`;
        col.append(linea);
      });
    }
  }

  // Lista compacta para celular
  const lista = el('ol', { class: 'agenda-lista' });
  if (!visibles.length) lista.append(el('li', { class: 'vacio' }, el('p', {}, 'No hay citas este día.')));
  for (const c of visibles) {
    lista.append(
      el(
        'li',
        {},
        el(
          'button',
          { type: 'button', class: `agenda-lista__item turno--${c.status}`, onclick: () => abrirCita(c, ctx) },
          el('span', { class: 'agenda-lista__hora' }, hora(c.starts_at)),
          el('span', { class: 'agenda-lista__txt' }, el('strong', {}, c.customer_name), el('span', {}, `${c.service_name} · ${c.professional_name}`)),
          el('span', { class: `badge badge--${c.status}` }, ESTADOS[c.status])
        )
      )
    );
  }

  vaciar(raiz).append(
    barra,
    pros.length ? el('div', { class: 'tarjeta tarjeta--rejilla' }, el('div', { class: 'rejilla-scroll' }, rejilla)) : null,
    el('div', { class: 'tarjeta tarjeta--lista' }, lista),
    delDia.length
      ? el('p', { class: 'nota-pie' }, icono(I.reloj), ` Este día tiene ${delDia.length} ${delDia.length === 1 ? 'bloqueo' : 'bloqueos'}: ${delDia.map((t) => t.reason || 'sin motivo').join(', ')}.`)
      : null
  );

  // Lleva la vista a la hora actual o a la primera cita
  const scroll = raiz.querySelector('.rejilla-scroll');
  if (scroll) {
    const primera = visibles[0] ? minDelDia(visibles[0].starts_at, estado.dia) : desde;
    scroll.scrollTop = Math.max(0, (primera - desde) * PX_MIN - 40);
  }
}
