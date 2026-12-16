// Horario del salón y cierres (festivos, vacaciones, bloqueos de agenda).
import * as api from '../api.js';
import { el, vaciar, I, boton, campo, mostrarAviso, trabajando, toast, vacio, confirmar, parseRango } from '../ui.js';
import { hora, fechaLarga, ymdDe, hoyYmd, sumarDias } from '../../lib/format.js';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const hhmm = (t) => String(t || '').slice(0, 5);
const instante = (ymd, hm) => new Date(`${ymd}T${hm}:00-05:00`).toISOString();

function horarioSalon(ctx) {
  const admin = ctx.rol === 'admin';
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const filas = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = ctx.horarioSalon.find((x) => Number(x.weekday) === d);
    const abre = el('input', { type: 'checkbox', checked: Boolean(h), disabled: !admin, 'aria-label': `Abre el ${DIAS[d]}` });
    const desde = el('input', { type: 'time', step: '900', value: hhmm(h?.opens) || '08:00', disabled: !admin, 'aria-label': `${DIAS[d]}: abre` });
    const hasta = el('input', { type: 'time', step: '900', value: hhmm(h?.closes) || '19:00', disabled: !admin, 'aria-label': `${DIAS[d]}: cierra` });
    const estadoTxt = el('span', { class: 'sub fila-horario__estado' });
    const sync = () => {
      if (admin) desde.disabled = hasta.disabled = !abre.checked;
      estadoTxt.textContent = abre.checked ? '' : 'Cerrado';
    };
    abre.addEventListener('change', sync);
    sync();
    return { d, abre, desde, hasta, nodo: el('div', { class: 'fila-horario' }, el('label', { class: 'check check--mini' }, abre, el('span', {}, DIAS[d])), desde, el('span', { class: 'sub' }, 'a'), hasta, estadoTxt) };
  });
  const guardar = admin ? boton('Guardar horario', { clase: 'btn btn--sm' }) : null;
  guardar?.addEventListener('click', () => {
    const datos = [];
    for (const f of filas) {
      if (!f.abre.checked) continue;
      if (f.hasta.value <= f.desde.value) return mostrarAviso(aviso, 'error', `Revisa el ${DIAS[f.d].toLowerCase()}: la hora de cierre debe ser mayor que la de apertura.`);
      datos.push({ weekday: f.d, opens: f.desde.value, closes: f.hasta.value });
    }
    return trabajando(guardar, async () => {
      try {
        await api.guardarHorarioSalon(ctx.salonId, datos);
        await ctx.recargarBase();
        mostrarAviso(aviso, 'ok', 'Horario guardado. La web ya muestra los nuevos días y horas.');
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
  return el(
    'section',
    { class: 'tarjeta' },
    el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Horario de atención'), guardar),
    el('p', { class: 'ayuda' }, admin ? 'Los días sin marcar aparecen cerrados en la web. El horario de cada profesional se ajusta en Equipo.' : 'Solo la administración puede cambiar el horario.'),
    aviso,
    el('div', { class: 'horario-semanal' }, filas.map((f) => f.nodo))
  );
}

// Horario semanal del profesional que entra al panel (solo el suyo).
function miHorario(ctx, propio, horarios) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const mios = horarios.filter((h) => h.professional_id === propio.id);
  const filas = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = mios.find((x) => Number(x.weekday) === d);
    const salon = ctx.horarioSalon.find((x) => Number(x.weekday) === d);
    const trabaja = el('input', { type: 'checkbox', checked: Boolean(h), disabled: !salon, 'aria-label': `Trabajo el ${DIAS[d]}` });
    const desde = el('input', { type: 'time', step: '900', value: hhmm(h?.starts) || hhmm(salon?.opens) || '08:00', 'aria-label': `${DIAS[d]}: desde` });
    const hasta = el('input', { type: 'time', step: '900', value: hhmm(h?.ends) || hhmm(salon?.closes) || '19:00', 'aria-label': `${DIAS[d]}: hasta` });
    const estadoTxt = el('span', { class: 'sub fila-horario__estado' });
    const sync = () => {
      desde.disabled = hasta.disabled = !trabaja.checked;
      estadoTxt.textContent = !salon ? 'Salón cerrado' : trabaja.checked ? '' : 'Libre';
    };
    trabaja.addEventListener('change', sync);
    sync();
    return { d, salon, trabaja, desde, hasta, nodo: el('div', { class: 'fila-horario' }, el('label', { class: 'check check--mini' }, trabaja, el('span', {}, DIAS[d])), desde, el('span', { class: 'sub' }, 'a'), hasta, estadoTxt) };
  });
  const guardar = boton('Guardar mi horario', { clase: 'btn btn--sm' });
  guardar.addEventListener('click', () => {
    const datos = [];
    for (const f of filas) {
      if (!f.trabaja.checked) continue;
      if (f.hasta.value <= f.desde.value) return mostrarAviso(aviso, 'error', `Revisa el ${DIAS[f.d].toLowerCase()}: la hora final debe ser mayor que la inicial.`);
      datos.push({ weekday: f.d, starts: f.desde.value, ends: f.hasta.value });
    }
    return trabajando(guardar, async () => {
      try {
        await api.guardarHorarioDe(propio.id, datos);
        mostrarAviso(aviso, 'ok', 'Horario guardado. La web solo ofrecerá citas contigo en esas horas.');
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
  return el(
    'section',
    { class: 'tarjeta' },
    el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Mi horario semanal'), guardar),
    el('p', { class: 'ayuda' }, 'Marca los días y las horas en que atiendes. Siempre dentro del horario del salón.'),
    aviso,
    el('div', { class: 'horario-semanal' }, filas.map((f) => f.nodo))
  );
}

function formularioCierre(ctx, alGuardar, propio = null) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const hoy = hoyYmd();
  const quien = propio
    ? { value: propio.id }
    : el('select', {}, el('option', { value: '' }, 'Todo el salón'), ctx.profesionales.filter((p) => p.active).map((p) => el('option', { value: p.id }, p.full_name)));
  const diaDesde = el('input', { type: 'date', min: hoy, value: hoy });
  const diaHasta = el('input', { type: 'date', min: hoy, value: hoy });
  const todoDia = el('input', { type: 'checkbox', checked: true });
  const hDesde = el('input', { type: 'time', step: '900', value: '12:00' });
  const hHasta = el('input', { type: 'time', step: '900', value: '14:00' });
  const motivo = el('input', { type: 'text', maxlength: '200', placeholder: propio ? 'Ej.: Cita médica, vacaciones' : 'Ej.: Festivo, vacaciones, capacitación' });
  const horas = el('div', { class: 'form-grid' }, campo('Desde la hora', hDesde), campo('Hasta la hora', hHasta));
  const sync = () => {
    horas.hidden = todoDia.checked;
  };
  todoDia.addEventListener('change', sync);
  diaDesde.addEventListener('change', () => {
    if (diaHasta.value < diaDesde.value) diaHasta.value = diaDesde.value;
  });
  sync();
  const guardar = boton('Agregar bloqueo', { clase: 'btn btn--sm' });
  guardar.addEventListener('click', () => {
    if (!diaDesde.value || !diaHasta.value || diaHasta.value < diaDesde.value) return mostrarAviso(aviso, 'error', 'Revisa las fechas.');
    const desdeISO = todoDia.checked ? instante(diaDesde.value, '00:00') : instante(diaDesde.value, hDesde.value);
    const hastaISO = todoDia.checked ? instante(sumarDias(diaHasta.value, 1), '00:00') : instante(diaHasta.value, hHasta.value);
    if (new Date(hastaISO) <= new Date(desdeISO)) return mostrarAviso(aviso, 'error', 'La hora final debe ser mayor que la inicial.');
    return trabajando(guardar, async () => {
      try {
        await api.crearCierre({ salonId: ctx.salonId, profesionalId: quien.value, desdeISO, hastaISO, motivo: motivo.value.trim() });
        motivo.value = '';
        mostrarAviso(aviso, 'ok', 'Bloqueo agregado. Esas horas ya no se ofrecen en la web.');
        alGuardar();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
  return el(
    'div',
    { class: 'cierre-form' },
    aviso,
    propio ? null : campo('Aplica a', quien),
    el('div', { class: 'form-grid' }, campo('Desde el día', diaDesde), campo('Hasta el día', diaHasta)),
    el('label', { class: 'check check--mini' }, todoDia, el('span', {}, 'Todo el día')),
    horas,
    el('div', { class: 'form-grid form-grid--accion' }, campo('Motivo (opcional)', motivo), guardar)
  );
}

export async function render(raiz, ctx) {
  await ctx.recargarBase();
  const gestiona = ctx.rol === 'admin' || ctx.rol === 'reception';
  const propio = ctx.rol === 'professional' ? ctx.profesionales.find((p) => p.profile_id === ctx.perfil.id) : null;
  if (ctx.rol === 'professional' && !propio) {
    vaciar(raiz).append(vacio('Tu cuenta todavía no está vinculada a una ficha de profesional. Pídele a la administración que la vincule en Usuarios.'));
    return;
  }
  const horariosPro = propio ? await api.horariosDe() : [];
  const lista = el('div', { class: 'cierres' });

  async function pintarCierres() {
    const todos = await api.todosLosCierres();
    const ahora = new Date();
    const vigentes = todos
      .map((t) => ({ ...t, r: parseRango(t.during) }))
      .filter((t) => t.r && new Date(t.r.hasta) > ahora)
      .filter((t) => !propio || !t.professional_id || t.professional_id === propio.id)
      .sort((a, b) => new Date(a.r.desde) - new Date(b.r.desde));
    vaciar(lista);
    if (!vigentes.length) {
      lista.append(vacio('No hay cierres ni bloqueos próximos.'));
      return;
    }
    for (const t of vigentes) {
      const pro = ctx.profesionales.find((p) => p.id === t.professional_id);
      const d1 = ymdDe(t.r.desde);
      const finIncl = new Date(new Date(t.r.hasta).getTime() - 1).toISOString();
      const d2 = ymdDe(finIncl);
      const diaCompleto = hora(t.r.desde) === hora(new Date(`${d1}T00:00:00-05:00`).toISOString()) && hora(t.r.hasta) === hora(new Date(`${d1}T00:00:00-05:00`).toISOString());
      const cuando = diaCompleto
        ? d1 === d2
          ? `${fechaLarga(d1)} · todo el día`
          : `Del ${fechaLarga(d1)} al ${fechaLarga(d2)}`
        : d1 === ymdDe(t.r.hasta)
          ? `${fechaLarga(d1)} · ${hora(t.r.desde)} – ${hora(t.r.hasta)}`
          : `${fechaLarga(d1)} ${hora(t.r.desde)} – ${fechaLarga(ymdDe(t.r.hasta))} ${hora(t.r.hasta)}`;
      const borrar = gestiona || (propio && t.professional_id === propio.id)
        ? boton('', {
            clase: 'icon-btn icon-btn--peligro',
            ico: I.borrar,
            titulo: 'Quitar bloqueo',
            onclick: async () => {
              const ok = await confirmar({ titulo: '¿Quitar este bloqueo?', texto: `${cuando}. Esas horas volverán a ofrecerse en la web.`, si: 'Sí, quitar', peligro: true });
              if (!ok) return;
              try {
                await api.borrarCierre(t.id);
                toast('Bloqueo quitado.');
                pintarCierres();
              } catch (err) {
                toast(err.message, 'error');
              }
            },
          })
        : null;
      lista.append(
        el(
          'div',
          { class: 'cierre' },
          el('div', {}, el('p', { class: 'cierre__cuando' }, cuando), el('p', { class: 'sub' }, `${pro ? pro.full_name : 'Todo el salón'}${t.reason ? ` · ${t.reason}` : ''}`)),
          borrar
        )
      );
    }
  }

  vaciar(raiz).append(
    el(
      'div',
      { class: 'rejilla-resumen' },
      propio ? miHorario(ctx, propio, horariosPro) : horarioSalon(ctx),
      el(
        'section',
        { class: 'tarjeta' },
        el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, propio ? 'Mis bloqueos' : 'Cierres y bloqueos')),
        el('p', { class: 'ayuda' }, propio ? 'Bloquea un rato o varios días en los que no puedes atender. También ves los cierres de todo el salón.' : 'Festivos, vacaciones o un rato sin citas. Las citas ya agendadas no se borran: revísalas en la agenda.'),
        gestiona || propio ? formularioCierre(ctx, pintarCierres, propio) : null,
        lista
      )
    )
  );
  await pintarCierres();
}
