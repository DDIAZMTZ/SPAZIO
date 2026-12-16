// Servicios: catálogo que ve el público al reservar (precios, duración, visibilidad).
import * as api from '../api.js';
import { el, vaciar, I, boton, ventana, campo, mostrarAviso, trabajando, toast, vacio } from '../ui.js';
import { precio, duracion } from '../../lib/format.js';

function formulario(ctx, s = null) {
  const nuevo = !s;
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const cat = el('select', {}, ctx.categorias.map((c) => el('option', { value: c.id, selected: s?.specialty_id === c.id }, c.name)));
  const nombre = el('input', { type: 'text', maxlength: '120', value: s?.name || '' });
  const desc = el('textarea', { rows: '3', maxlength: '400' });
  desc.value = s?.description || '';
  const dur = el('input', { type: 'number', min: '5', max: '480', step: '5', value: String(s?.duration_min ?? 60) });
  const pre = el('input', { type: 'number', min: '0', step: '1000', value: String(s?.price_cop ?? 0) });
  const orden = el('input', { type: 'number', min: '0', max: '999', value: String(s?.sort_order ?? 0) });
  const activo = el('input', { type: 'checkbox', checked: s ? s.active : true });
  const activos = ctx.profesionales.filter((p) => p.active);
  const asignar = nuevo && activos.length ? el('input', { type: 'checkbox', checked: true }) : null;

  const guardar = boton(nuevo ? 'Crear servicio' : 'Guardar cambios', { clase: 'btn' });
  const vent = ventana({
    titulo: nuevo ? 'Nuevo servicio' : 'Editar servicio',
    subtitulo: nuevo ? 'Aparecerá en la web y en la ventana de reservas.' : s.name,
    ancho: 'md',
    contenido: [
      aviso,
      el(
        'div',
        { class: 'form-grid' },
        campo('Categoría', cat),
        campo('Nombre', nombre),
        el('div', { class: 'span-2' }, campo('Descripción (opcional)', desc, 'Se muestra al cliente al elegir el servicio.')),
        campo('Duración (minutos)', dur, 'Define cuánto tiempo bloquea la agenda.'),
        campo('Precio (COP)', pre, '0 = se muestra "Valor en el salón".'),
        campo('Orden', orden, 'Menor número aparece primero.'),
        el('label', { class: 'check span-2' }, activo, el('span', {}, 'Visible para reservar en la web')),
        asignar ? el('label', { class: 'check span-2' }, asignar, el('span', {}, `Asignarlo a todo el equipo activo (${activos.length})`)) : null
      ),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });

  guardar.addEventListener('click', () => {
    const datos = {
      specialty_id: cat.value,
      name: nombre.value.replace(/\s+/g, ' ').trim(),
      description: desc.value.trim() || null,
      duration_min: Number(dur.value),
      price_cop: Math.round(Number(pre.value)),
      sort_order: Number(orden.value) || 0,
      active: activo.checked,
    };
    if (datos.name.length < 2) return mostrarAviso(aviso, 'error', 'Escribe el nombre del servicio.');
    if (!(datos.duration_min >= 5 && datos.duration_min <= 480)) return mostrarAviso(aviso, 'error', 'La duración debe estar entre 5 y 480 minutos.');
    if (!(datos.price_cop >= 0)) return mostrarAviso(aviso, 'error', 'El precio no puede ser negativo.');
    return trabajando(guardar, async () => {
      try {
        if (nuevo) {
          const { id } = await api.crearServicio({ ...datos, salon_id: ctx.salonId });
          if (asignar?.checked) await api.asignarServicioATodos(id, activos.map((p) => p.id));
        } else {
          await api.editarServicio(s.id, datos);
        }
        vent.cerrar();
        toast(nuevo ? 'Servicio creado.' : 'Servicio actualizado.');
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
  if (!silencioso && admin) accion.append(boton('Nuevo servicio', { clase: 'btn btn--sm', ico: I.mas, onclick: () => formulario(ctx) }));
  await ctx.recargarBase();

  const bloques = ctx.categorias.map((cat) => {
    const lista = ctx.servicios.filter((s) => s.specialty_id === cat.id);
    const filas = lista.map((s) => {
      const conPro = ctx.proServicios.filter((ps) => ps.service_id === s.id).length;
      const switchActivo = admin
        ? el('input', {
            type: 'checkbox',
            class: 'switch',
            checked: s.active,
            'aria-label': `Visible: ${s.name}`,
            onchange: async (e) => {
              const valor = e.target.checked;
              try {
                await api.editarServicio(s.id, { active: valor });
                toast(valor ? `${s.name} visible en la web.` : `${s.name} oculto de la web.`);
                await ctx.recargarBase();
              } catch (err) {
                e.target.checked = !valor;
                toast(err.message, 'error');
              }
            },
          })
        : el('span', { class: `badge ${s.active ? 'badge--confirmed' : 'badge--cancelled'}` }, s.active ? 'Visible' : 'Oculto');
      return el(
        'tr',
        { class: s.active ? '' : 'fila--inactiva' },
        el('td', { 'data-etq': 'Servicio' }, el('strong', {}, s.name), s.description ? el('span', { class: 'sub' }, s.description) : null),
        el('td', { 'data-etq': 'Duración' }, duracion(s.duration_min)),
        el('td', { 'data-etq': 'Precio', class: 'precio' }, precio(s.price_cop)),
        el('td', { 'data-etq': 'Equipo' }, conPro ? `${conPro} ${conPro === 1 ? 'profesional' : 'profesionales'}` : el('span', { class: 'alerta-txt' }, 'Nadie lo atiende')),
        el('td', { 'data-etq': 'Visible' }, switchActivo),
        el('td', { class: 'tabla__acciones' }, admin ? boton('', { clase: 'icon-btn', ico: I.editar, titulo: `Editar ${s.name}`, onclick: () => formulario(ctx, s) }) : null)
      );
    });
    return el(
      'section',
      { class: 'tarjeta' },
      el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, cat.name), el('span', { class: 'cuenta cuenta--suave' }, String(lista.length))),
      lista.length
        ? el(
            'div',
            { class: 'tabla-cont' },
            el(
              'table',
              { class: 'tabla' },
              el('thead', {}, el('tr', {}, ['Servicio', 'Duración', 'Precio', 'Equipo', 'Visible', ''].map((t) => el('th', { scope: 'col' }, t)))),
              el('tbody', {}, filas)
            )
          )
        : vacio('Sin servicios en esta categoría.')
    );
  });

  vaciar(raiz).append(
    admin ? null : el('p', { class: 'aviso aviso--info' }, 'Solo la administración puede cambiar servicios y precios.'),
    ...bloques
  );
}
