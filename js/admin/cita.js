// Detalle de una cita, cambio de estado, reprogramación y cita nueva creada por el salón.
import * as api from './api.js';
import { el, vaciar, mostrarAviso, icono, I, badge, boton, ventana, confirmar, toast, enlaceWaCliente, campo, cargando, trabajando } from './ui.js';
import { hora, fechaLarga, ymdDe, hoyYmd, precio, duracion, telVisible, horaNum } from '../lib/format.js';
import * as v from '../lib/validate.js';

const DIRECCION = 'Calle 1 #19C-66, Los Corales, Valledupar';

export function mensajeWa(c, tipo = 'confirmar') {
  const nombre = String(c.customer_name || '').split(' ')[0];
  const cuando = `${fechaLarga(ymdDe(c.starts_at))} a las ${hora(c.starts_at)}`;
  if (tipo === 'confirmar')
    return `Hola ${nombre}, te escribimos de Spazio Beauty & Nails. Tu cita de ${c.service_name} quedó confirmada para el ${cuando}. Código: ${c.code}. Te esperamos en ${DIRECCION}.`;
  if (tipo === 'cancelar')
    return `Hola ${nombre}, te escribimos de Spazio Beauty & Nails. Tu cita de ${c.service_name} del ${cuando} (código ${c.code}) fue cancelada. Si quieres, te ayudamos a agendar otra fecha.`;
  if (tipo === 'reprogramar')
    return `Hola ${nombre}, te escribimos de Spazio Beauty & Nails. Tu cita de ${c.service_name} (código ${c.code}) quedó para el ${cuando}. Te esperamos.`;
  return `Hola ${nombre}, te escribimos de Spazio Beauty & Nails sobre tu cita de ${c.service_name} del ${cuando} (código ${c.code}).`;
}

function abrirWa(c, tipo) {
  const url = enlaceWaCliente(c.customer_phone, mensajeWa(c, tipo));
  if (url) window.open(url, '_blank', 'noopener');
}

function avisoConWa(texto, c, tipo) {
  toast(texto, 'ok', { accion: 'Avisar por WhatsApp', alHacer: () => abrirWa(c, tipo), duracion: 9000 });
}

// Acciones posibles según el estado y el rol
function accionesDe(c, rol) {
  const gestiona = rol === 'admin' || rol === 'reception';
  const a = [];
  if (c.status === 'pending' && gestiona) a.push(['confirmed', 'Confirmar', 'btn']);
  if (['pending', 'confirmed'].includes(c.status) && gestiona) a.push(['reprogramar', 'Reprogramar', 'btn btn--borde']);
  if (['confirmed', 'in_service'].includes(c.status)) a.push(['completed', 'Marcar atendida', 'btn btn--borde']);
  if (c.status === 'confirmed') a.push(['no_show', 'No asistió', 'btn btn--borde']);
  if (['pending', 'confirmed'].includes(c.status) && gestiona) a.push(['cancelled', 'Cancelar cita', 'btn btn--peligro-borde']);
  if (['completed', 'cancelled', 'no_show'].includes(c.status) && rol === 'admin') a.push(['confirmed', 'Reabrir como confirmada', 'btn btn--borde']);
  return a;
}

export async function cambiar(c, estado, recargar) {
  if (estado === 'cancelled') {
    const ok = await confirmar({
      titulo: '¿Cancelar esta cita?',
      texto: `${c.customer_name} · ${c.service_name}, ${fechaLarga(ymdDe(c.starts_at))} a las ${hora(c.starts_at)}. El horario quedará libre.`,
      si: 'Sí, cancelar',
      peligro: true,
    });
    if (!ok) return false;
  }
  await api.cambiarEstado(c.id, estado);
  const textos = { confirmed: 'Cita confirmada.', completed: 'Cita marcada como atendida.', no_show: 'Marcada como no asistió.', cancelled: 'Cita cancelada.', in_service: 'Cita en servicio.' };
  if (estado === 'confirmed' && c.customer_phone) avisoConWa(textos.confirmed, c, 'confirmar');
  else if (estado === 'cancelled' && c.customer_phone) avisoConWa(textos.cancelled, c, 'cancelar');
  else toast(textos[estado] || 'Cita actualizada.');
  await recargar?.();
  return true;
}

export function abrirCita(c, ctx) {
  const gestiona = ctx.rol === 'admin' || ctx.rol === 'reception';
  const fin = c.ends_at;
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const wa = c.customer_phone ? enlaceWaCliente(c.customer_phone, mensajeWa(c, c.status === 'pending' ? 'confirmar' : 'otro')) : null;

  const contenido = [
    aviso,
    el(
      'div',
      { class: 'detalle__cabeza' },
      el('div', {}, el('p', { class: 'detalle__servicio' }, c.service_name), el('p', { class: 'detalle__cuando' }, `${fechaLarga(ymdDe(c.starts_at))} · ${hora(c.starts_at)} – ${hora(fin)}`)),
      badge(c.status)
    ),
    el(
      'dl',
      { class: 'detalle__datos' },
      el('div', {}, el('dt', {}, 'Código'), el('dd', { class: 'codigo' }, c.code)),
      el('div', {}, el('dt', {}, 'Cliente'), el('dd', {}, c.customer_name)),
      el('div', {}, el('dt', {}, 'Celular'), el('dd', {}, c.customer_phone ? telVisible(c.customer_phone) : '—')),
      el('div', {}, el('dt', {}, 'Dirección'), el('dd', {}, c.customer_address || '—')),
      el('div', {}, el('dt', {}, 'Profesional'), el('dd', {}, c.professional_name)),
      c.price_cop !== null && c.price_cop !== undefined ? el('div', {}, el('dt', {}, 'Precio'), el('dd', {}, precio(c.price_cop))) : null,
      el('div', {}, el('dt', {}, 'Origen'), el('dd', {}, c.source === 'salon' ? 'Creada en el salón' : 'Reserva web')),
      c.created_at ? el('div', {}, el('dt', {}, 'Recibida'), el('dd', {}, `${fechaLarga(ymdDe(c.created_at))}, ${hora(c.created_at)}`)) : null,
      c.notes ? el('div', { class: 'detalle__notas' }, el('dt', {}, 'Notas del cliente'), el('dd', {}, c.notes)) : null
    ),
    c.customer_phone
      ? el(
          'div',
          { class: 'detalle__contacto' },
          wa ? el('a', { class: 'btn btn--sm btn--whatsapp', href: wa, target: '_blank', rel: 'noopener' }, icono(I.wa), 'WhatsApp') : null,
          el('a', { class: 'btn btn--sm btn--borde', href: `tel:${c.customer_phone}` }, icono(I.tel), 'Llamar')
        )
      : null,
  ];

  const vent = ventana({ titulo: `Cita ${c.code}`, subtitulo: c.customer_name, contenido, ancho: 'md' });
  const botones = accionesDe(c, ctx.rol).map(([accion, texto, clase]) => {
    const b = boton(texto, {
      clase,
      onclick: async () => {
        if (accion === 'reprogramar') {
          vent.cerrar();
          reprogramar(c, ctx);
          return;
        }
        try {
          await trabajando(b, async () => {
            const hecho = await cambiar(c, accion, ctx.recargar);
            if (hecho) vent.cerrar();
          });
        } catch (err) {
          mostrarAviso(aviso, 'error', err.message);
        }
      },
    });
    return b;
  });
  vent.acciones(botones);
  if (!gestiona && botones.length === 0) vent.acciones([]);
  return vent;
}

// Selector de horario: fecha + horas libres del panel
function selectorHorario({ servicioId, profesionalId, ymdInicial, alElegir }) {
  const fecha = el('input', { type: 'date', min: hoyYmd(), value: ymdInicial || hoyYmd(), required: true });
  const zona = el('div', { class: 'horas', 'aria-live': 'polite' });
  let elegido = null;

  async function cargar() {
    elegido = null;
    alElegir(null);
    const sid = servicioId();
    if (!sid || !fecha.value) {
      vaciar(zona).append(el('p', { class: 'ayuda' }, 'Elige servicio y fecha para ver las horas libres.'));
      return;
    }
    vaciar(zona).append(cargando('Buscando horas libres…'));
    try {
      const filas = await api.horariosLibres(sid, fecha.value, profesionalId() || null);
      const slots = [...new Set((filas || []).map((f) => (typeof f === 'string' ? f : Object.values(f)[0])))];
      vaciar(zona);
      if (!slots.length) {
        zona.append(el('p', { class: 'ayuda' }, 'No hay horas libres ese día con esa selección.'));
        return;
      }
      const grupos = [['Mañana', (h) => h < 12], ['Tarde', (h) => h >= 12 && h < 17], ['Noche', (h) => h >= 17]];
      for (const [nombre, cond] of grupos) {
        const lista = slots.filter((s) => cond(horaNum(s)));
        if (!lista.length) continue;
        zona.append(
          el('p', { class: 'horas__grupo' }, nombre),
          el(
            'div',
            { class: 'horas__lista' },
            lista.map((s) =>
              el(
                'button',
                {
                  type: 'button',
                  class: 'hora',
                  'aria-pressed': 'false',
                  onclick: (e) => {
                    elegido = s;
                    zona.querySelectorAll('.hora').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
                    alElegir(s);
                  },
                },
                hora(s)
              )
            )
          )
        );
      }
    } catch (err) {
      vaciar(zona).append(el('p', { class: 'aviso aviso--error' }, err.message));
    }
  }
  fecha.addEventListener('change', cargar);
  return { fecha, zona, cargar, elegido: () => elegido };
}

export function reprogramar(c, ctx) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const pros = ctx.profesionales.filter((p) => p.active && ctx.proServicios.some((ps) => ps.professional_id === p.id && ps.service_id === c.service_id));
  const proSel = el('select', {}, el('option', { value: '' }, 'Cualquiera disponible'), pros.map((p) => el('option', { value: p.id }, p.full_name)));
  let inicio = null;
  const guardar = boton('Guardar nuevo horario', { clase: 'btn', disabled: true });
  const sel = selectorHorario({
    servicioId: () => c.service_id,
    profesionalId: () => proSel.value,
    ymdInicial: ymdDe(c.starts_at) < hoyYmd() ? hoyYmd() : ymdDe(c.starts_at),
    alElegir: (s) => {
      inicio = s;
      guardar.disabled = !s;
    },
  });
  proSel.addEventListener('change', sel.cargar);
  const vent = ventana({
    titulo: 'Reprogramar cita',
    subtitulo: `${c.customer_name} · ${c.service_name} · ahora: ${fechaLarga(ymdDe(c.starts_at))}, ${hora(c.starts_at)}`,
    contenido: [aviso, el('div', { class: 'form-grid' }, campo('Nueva fecha', sel.fecha), campo('Profesional', proSel)), sel.zona],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });
  guardar.addEventListener('click', () =>
    trabajando(guardar, async () => {
      try {
        await api.reprogramar(c.id, inicio, proSel.value || null);
        vent.cerrar();
        avisoConWa('Cita reprogramada.', { ...c, starts_at: inicio }, 'reprogramar');
        await ctx.recargar?.();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
        if (err.codigo === 'horario_ocupado') sel.cargar();
      }
    })
  );
  sel.cargar();
}

export function nuevaCita(ctx, pre = {}) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const activos = ctx.servicios.filter((s) => s.active);
  const servSel = el(
    'select',
    { required: true },
    el('option', { value: '' }, 'Elige un servicio'),
    ctx.categorias.map((cat) =>
      el(
        'optgroup',
        { label: cat.name },
        activos.filter((s) => s.specialty_id === cat.id).map((s) => el('option', { value: s.id }, `${s.name} · ${duracion(s.duration_min)}`))
      )
    )
  );
  const proSel = el('select', {}, el('option', { value: '' }, 'Cualquiera disponible'));
  const llenarPros = () => {
    vaciar(proSel).append(
      el('option', { value: '' }, 'Cualquiera disponible'),
      ...ctx.profesionales
        .filter((p) => p.active && (!servSel.value || ctx.proServicios.some((ps) => ps.professional_id === p.id && ps.service_id === servSel.value)))
        .map((p) => el('option', { value: p.id }, p.full_name))
    );
  };
  llenarPros();
  const nombre = el('input', { type: 'text', autocomplete: 'off', maxlength: '120', value: pre.nombre || '', required: true });
  const tel = el('input', { type: 'tel', inputmode: 'tel', maxlength: '16', value: pre.telefono ? telVisible(pre.telefono) : '', placeholder: '300 123 4567', required: true });
  const dir = el('input', { type: 'text', maxlength: '200', value: pre.direccion || '' });
  const notas = el('input', { type: 'text', maxlength: '300' });

  let inicio = null;
  const guardar = boton('Crear cita', { clase: 'btn', disabled: true });
  const sel = selectorHorario({
    servicioId: () => servSel.value,
    profesionalId: () => proSel.value,
    ymdInicial: pre.ymd,
    alElegir: (s) => {
      inicio = s;
      guardar.disabled = !s;
    },
  });
  servSel.addEventListener('change', () => {
    llenarPros();
    sel.cargar();
  });
  proSel.addEventListener('change', sel.cargar);

  const vent = ventana({
    titulo: 'Nueva cita',
    subtitulo: 'Para clientes que llaman o llegan al salón. Queda confirmada de una vez.',
    ancho: 'lg',
    contenido: [
      aviso,
      el('h3', { class: 'vent__seccion' }, '1. Servicio y horario'),
      el('div', { class: 'form-grid form-grid--3' }, campo('Servicio', servSel), campo('Profesional', proSel), campo('Fecha', sel.fecha)),
      sel.zona,
      el('h3', { class: 'vent__seccion' }, '2. Datos del cliente'),
      el('div', { class: 'form-grid' }, campo('Nombre completo', nombre), campo('Celular', tel), campo('Dirección (opcional)', dir), campo('Notas (opcional)', notas)),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });

  guardar.addEventListener('click', () => {
    const n = v.nombre(nombre.value);
    const t = v.telefono(tel.value);
    v.marcar(nombre, Boolean(n));
    v.marcar(tel, Boolean(t));
    if (!n || !t) {
      mostrarAviso(aviso, 'error', !n ? 'Escribe el nombre del cliente.' : 'Escribe un celular válido.');
      vent.cuerpo.scrollTop = 0;
      return;
    }
    return trabajando(guardar, async () => {
      try {
        await api.crearCita({ servicioId: servSel.value, inicioISO: inicio, profesionalId: proSel.value, nombre: n, telefono: t, direccion: dir.value.trim(), notas: notas.value.trim() });
        vent.cerrar();
        const s = ctx.servicios.find((x) => x.id === servSel.value);
        toast(`Cita creada: ${n} · ${s?.name || ''} · ${hora(inicio)}`);
        await ctx.recargar?.();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
        vent.cuerpo.scrollTop = 0;
        if (err.codigo === 'horario_ocupado') sel.cargar();
      }
    });
  });
  if (pre.servicioId) {
    servSel.value = pre.servicioId;
    llenarPros();
  }
  sel.cargar();
}
