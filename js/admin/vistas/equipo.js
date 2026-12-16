// Equipo: profesionales, qué servicios atienden y en qué horario.
import * as api from '../api.js';
import { el, vaciar, I, boton, ventana, campo, mostrarAviso, trabajando, toast, vacio } from '../ui.js';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const hhmm = (t) => String(t || '').slice(0, 5);

function formulario(ctx, horarios, p = null) {
  const nuevo = !p;
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const nombre = el('input', { type: 'text', maxlength: '80', value: p?.full_name || '' });
  const activo = el('input', { type: 'checkbox', checked: p ? p.active : true });
  const orden = el('input', { type: 'number', min: '0', max: '999', value: String(p?.sort_order ?? 0) });

  // Servicios que atiende
  const actuales = new Set(ctx.proServicios.filter((ps) => ps.professional_id === p?.id).map((ps) => ps.service_id));
  const checks = [];
  const servicios = el(
    'div',
    { class: 'grupo-checks' },
    ctx.categorias.map((cat) => {
      const lista = ctx.servicios.filter((s) => s.specialty_id === cat.id);
      if (!lista.length) return null;
      const todos = el('input', { type: 'checkbox' });
      const items = lista.map((s) => {
        const c = el('input', { type: 'checkbox', value: s.id, checked: nuevo ? true : actuales.has(s.id) });
        checks.push(c);
        return el('label', { class: 'check check--mini' }, c, el('span', {}, s.name, s.active ? '' : ' (oculto)'));
      });
      const sync = () => {
        const marcados = items.filter((i) => i.querySelector('input').checked).length;
        todos.checked = marcados === items.length;
        todos.indeterminate = marcados > 0 && marcados < items.length;
      };
      todos.addEventListener('change', () => {
        items.forEach((i) => (i.querySelector('input').checked = todos.checked));
        sync();
      });
      items.forEach((i) => i.querySelector('input').addEventListener('change', sync));
      sync();
      return el('fieldset', { class: 'grupo-checks__cat' }, el('legend', {}, el('label', { class: 'check check--mini' }, todos, el('strong', {}, cat.name))), items);
    })
  );

  // Horario semanal (por defecto, el del salón)
  const base = nuevo ? ctx.horarioSalon.map((h) => ({ weekday: h.weekday, starts: h.opens, ends: h.closes })) : horarios.filter((h) => h.professional_id === p.id);
  const filasHorario = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const h = base.find((x) => Number(x.weekday) === d);
    const trabaja = el('input', { type: 'checkbox', checked: Boolean(h), 'aria-label': `Trabaja el ${DIAS[d]}` });
    const desde = el('input', { type: 'time', value: hhmm(h?.starts) || '08:00', step: '900', 'aria-label': `${DIAS[d]}: desde` });
    const hasta = el('input', { type: 'time', value: hhmm(h?.ends) || '19:00', step: '900', 'aria-label': `${DIAS[d]}: hasta` });
    const sync = () => {
      desde.disabled = hasta.disabled = !trabaja.checked;
    };
    trabaja.addEventListener('change', sync);
    sync();
    return { d, trabaja, desde, hasta, nodo: el('div', { class: 'fila-horario' }, el('label', { class: 'check check--mini' }, trabaja, el('span', {}, DIAS[d])), desde, el('span', { class: 'sub' }, 'a'), hasta) };
  });

  const guardar = boton(nuevo ? 'Agregar al equipo' : 'Guardar cambios', { clase: 'btn' });
  const vent = ventana({
    titulo: nuevo ? 'Nuevo profesional' : 'Editar profesional',
    subtitulo: nuevo ? 'No necesita cuenta: solo define qué hace y cuándo trabaja.' : p.full_name,
    ancho: 'lg',
    contenido: [
      aviso,
      el('div', { class: 'form-grid form-grid--3' }, campo('Nombre', nombre), campo('Orden en la agenda', orden), el('label', { class: 'check check--centro' }, activo, el('span', {}, 'Activo (recibe reservas)'))),
      el('h3', { class: 'vent__seccion' }, 'Servicios que atiende'),
      servicios,
      el('h3', { class: 'vent__seccion' }, 'Horario semanal'),
      el('p', { class: 'ayuda' }, 'Las reservas solo se ofrecen dentro de este horario y del horario del salón.'),
      el('div', { class: 'horario-semanal' }, filasHorario.map((f) => f.nodo)),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });

  guardar.addEventListener('click', () => {
    const n = nombre.value.replace(/\s+/g, ' ').trim();
    if (n.length < 2) return mostrarAviso(aviso, 'error', 'Escribe el nombre.');
    const horario = [];
    for (const f of filasHorario) {
      if (!f.trabaja.checked) continue;
      if (!f.desde.value || !f.hasta.value || f.hasta.value <= f.desde.value) return mostrarAviso(aviso, 'error', `Revisa el horario del ${DIAS[f.d].toLowerCase()}: la hora final debe ser mayor que la inicial.`);
      horario.push({ weekday: f.d, starts: f.desde.value, ends: f.hasta.value });
    }
    const ids = checks.filter((c) => c.checked).map((c) => c.value);
    return trabajando(guardar, async () => {
      try {
        let id = p?.id;
        if (nuevo) ({ id } = await api.crearProfesional({ salon_id: ctx.salonId, full_name: n, active: activo.checked, sort_order: Number(orden.value) || 0 }));
        else await api.editarProfesional(id, { full_name: n, active: activo.checked, sort_order: Number(orden.value) || 0 });
        await api.guardarServiciosDe(id, ids);
        await api.guardarHorarioDe(id, horario);
        vent.cerrar();
        toast(nuevo ? `${n} se agregó al equipo.` : 'Cambios guardados.');
        await ctx.recargarBase();
        ctx.recargar();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
}

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  const admin = ctx.rol === 'admin';
  await ctx.recargarBase();
  const horarios = await api.horariosDe();
  if (!silencioso && admin) accion.append(boton('Agregar profesional', { clase: 'btn btn--sm', ico: I.mas, onclick: () => formulario(ctx, horarios) }));

  const tarjetas = ctx.profesionales.map((p) => {
    const suyos = ctx.proServicios.filter((ps) => ps.professional_id === p.id).length;
    const h = horarios.filter((x) => x.professional_id === p.id);
    const semana = el(
      'div',
      { class: 'semana' },
      [1, 2, 3, 4, 5, 6, 0].map((d) => {
        const x = h.find((y) => Number(y.weekday) === d);
        return el('span', { class: `semana__dia${x ? ' is-activo' : ''}`, title: x ? `${DIAS[d]}: ${hhmm(x.starts)}–${hhmm(x.ends)}` : `${DIAS[d]}: no trabaja` }, DIAS_CORTOS[d]);
      })
    );
    const rango = h.length ? `${hhmm(h[0].starts)} – ${hhmm(h[0].ends)}${h.some((y) => y.starts !== h[0].starts || y.ends !== h[0].ends) ? ' (varía)' : ''}` : 'Sin horario';
    return el(
      'article',
      { class: `pro${p.active ? '' : ' pro--inactivo'}` },
      el(
        'div',
        { class: 'pro__cabeza' },
        el('span', { class: 'pro__avatar', 'aria-hidden': 'true' }, p.full_name.split(' ').slice(0, 2).map((x) => x[0]).join('').toUpperCase()),
        el('div', {}, el('h3', {}, p.full_name), el('span', { class: `badge ${p.active ? 'badge--confirmed' : 'badge--cancelled'}` }, p.active ? 'Activo' : 'Inactivo'))
      ),
      el('p', { class: 'pro__dato' }, `${suyos} ${suyos === 1 ? 'servicio' : 'servicios'} · ${rango}`),
      semana,
      p.profile_id ? el('p', { class: 'sub' }, 'Tiene cuenta para ver su agenda') : null,
      admin ? boton('Editar', { clase: 'btn btn--sm btn--borde', ico: I.editar, onclick: () => formulario(ctx, horarios, p) }) : null
    );
  });

  vaciar(raiz).append(
    admin ? null : el('p', { class: 'aviso aviso--info' }, 'Solo la administración puede modificar el equipo.'),
    tarjetas.length ? el('div', { class: 'equipo' }, tarjetas) : vacio('Aún no hay profesionales. Agrega al menos uno para recibir reservas.')
  );
}
