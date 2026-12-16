// Promociones: franja de temporada en el inicio de la web, con fechas. Solo administración.
import * as api from '../api.js';
import { el, vaciar, I, boton, ventana, campo, mostrarAviso, trabajando, toast, vacio, confirmar } from '../ui.js';
import { hoyYmd, diaNum, mesCorto } from '../../lib/format.js';
import { prepararFoto, TIPOS_ACEPTADOS } from '../imagen.js';

const MAX_WEB = 3; // public_promotions devuelve hasta 3 vigentes
const BOTONES = {
  reservar: 'Reservar cita',
  servicios: 'Ver servicios',
  whatsapp: 'Pedirla por WhatsApp',
  ninguno: 'Sin botón',
};
const hayWhatsapp = () => Boolean(String(window.APP_CONFIG?.whatsapp || '').replace(/\D/g, ''));
const limpiar = (t) => t.replace(/\s+/g, ' ').trim();
const fechaCorta = (ymd) => `${diaNum(ymd)} ${mesCorto(ymd)}`;

function estado(p, hoy = hoyYmd()) {
  if (!p.active) return { texto: 'Pausada', clase: 'cancelled' };
  if (p.starts_on > hoy) return { texto: `Empieza el ${fechaCorta(p.starts_on)}`, clase: 'pending' };
  if (p.ends_on && p.ends_on < hoy) return { texto: 'Terminó', clase: 'no_show' };
  return { texto: 'En la web', clase: 'confirmed' };
}

function vigencia(p) {
  if (p.ends_on) return `Del ${fechaCorta(p.starts_on)} al ${fechaCorta(p.ends_on)}`;
  return `Desde el ${fechaCorta(p.starts_on)}, sin fecha de fin`;
}

// ---------- Crear / editar ----------
function formulario(ctx, p = null) {
  const nuevo = !p;
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const titulo = el('input', { type: 'text', maxlength: '70', value: p?.title || '', placeholder: 'Ej.: Diciembre de brillo' });
  const cuerpo = el('textarea', { rows: '3', maxlength: '220', placeholder: 'Ej.: Manicure y pedicure semipermanente con 20% de descuento.' });
  cuerpo.value = p?.body || '';
  const sello = el('input', { type: 'text', maxlength: '14', value: p?.highlight || '', placeholder: 'Ej.: 20%' });
  const cta = el('select', {}, Object.entries(BOTONES).map(([v, t]) => el('option', { value: v, selected: (p?.cta || 'reservar') === v }, t)));
  const activos = ctx.servicios.filter((s) => s.active);
  const servicio = el(
    'select',
    {},
    el('option', { value: '' }, 'Que la clienta elija el servicio'),
    ctx.categorias.map((c) => {
      const lista = activos.filter((s) => s.specialty_id === c.id);
      return lista.length ? el('optgroup', { label: c.name }, lista.map((s) => el('option', { value: s.id, selected: p?.service_id === s.id }, s.name))) : null;
    })
  );
  const campoServicio = campo('Servicio de la promoción', servicio, 'El botón abre la reserva con este servicio ya elegido.');
  const ayudaWa = el('p', { class: 'ayuda span-2' }, 'Aún no hay número de WhatsApp configurado: mientras tanto, el botón abre la reserva.');
  const desde = el('input', { type: 'date', value: p?.starts_on || hoyYmd(), required: true });
  const hasta = el('input', { type: 'date', value: p?.ends_on || '' });
  const orden = el('input', { type: 'number', min: '0', max: '999', value: String(p?.sort_order ?? 0) });
  const activa = el('input', { type: 'checkbox', checked: p ? p.active : true });

  // Foto opcional: se sube al guardar.
  let archivo = null;
  let quitar = false;
  let urlLocal = null;
  const vista = el('img', { class: 'promo-form__foto', alt: '' });
  const elegir = el('input', { type: 'file', accept: TIPOS_ACEPTADOS, hidden: true });
  const btnElegir = boton('Elegir foto', { clase: 'btn btn--borde btn--sm', ico: I.galeria, onclick: () => elegir.click() });
  const btnQuitar = boton('Quitar foto', { clase: 'btn btn--texto btn--sm' });
  const pintarFoto = () => {
    const src = urlLocal || (!quitar && p?.image_path ? api.urlFoto(p.image_path) : null);
    vista.hidden = !src;
    if (src) vista.src = src;
    btnElegir.lastChild.textContent = src ? 'Cambiar foto' : 'Elegir foto';
    btnQuitar.hidden = !src;
  };
  elegir.addEventListener('change', () => {
    const f = elegir.files[0];
    if (!f) return;
    if (urlLocal) URL.revokeObjectURL(urlLocal);
    archivo = f;
    quitar = false;
    urlLocal = URL.createObjectURL(f);
    pintarFoto();
  });
  btnQuitar.addEventListener('click', () => {
    if (urlLocal) URL.revokeObjectURL(urlLocal);
    archivo = null;
    urlLocal = null;
    quitar = true;
    pintarFoto();
  });
  pintarFoto();

  const actualizarCta = () => {
    campoServicio.hidden = cta.value !== 'reservar';
    ayudaWa.hidden = !(cta.value === 'whatsapp' && !hayWhatsapp());
  };
  cta.addEventListener('change', actualizarCta);
  actualizarCta();

  const guardar = boton(nuevo ? 'Crear promoción' : 'Guardar cambios', { clase: 'btn' });
  const vent = ventana({
    titulo: nuevo ? 'Nueva promoción' : 'Editar promoción',
    subtitulo: 'Se muestra en el inicio de la web entre las fechas que elijas.',
    ancho: 'lg',
    contenido: [
      aviso,
      el(
        'div',
        { class: 'form-grid' },
        el('div', { class: 'span-2' }, campo('Título', titulo)),
        el('div', { class: 'span-2' }, campo('Texto (opcional)', cuerpo, 'Hasta 220 caracteres. Incluye condiciones si las hay.')),
        campo('Sello (opcional)', sello, 'Texto corto que resalta: 20%, 2x1, Nuevo.'),
        campo('Botón', cta),
        el('div', { class: 'span-2' }, campoServicio),
        ayudaWa,
        el(
          'div',
          { class: 'span-2 promo-form__foto-campo' },
          el('span', { class: 'promo-form__etq' }, 'Foto (opcional)'),
          vista,
          el('div', { class: 'promo-form__foto-acciones' }, btnElegir, btnQuitar, elegir)
        ),
        campo('Desde', desde),
        campo('Hasta (opcional)', hasta, 'Vacío: sigue hasta que la pauses.'),
        campo('Orden', orden, 'Menor número aparece primero.'),
        el('label', { class: 'check span-2' }, activa, el('span', {}, 'Activa (se ve en la web dentro de las fechas)'))
      ),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
    alCerrar: () => urlLocal && URL.revokeObjectURL(urlLocal),
  });

  guardar.addEventListener('click', () => {
    const datos = {
      title: limpiar(titulo.value),
      body: cuerpo.value.trim() || null,
      highlight: limpiar(sello.value) || null,
      cta: cta.value,
      service_id: cta.value === 'reservar' ? servicio.value || null : null,
      starts_on: desde.value,
      ends_on: hasta.value || null,
      sort_order: Number(orden.value) || 0,
      active: activa.checked,
    };
    if (datos.title.length < 3) return mostrarAviso(aviso, 'error', 'Escribe el título de la promoción.');
    if (!datos.starts_on) return mostrarAviso(aviso, 'error', 'Elige desde qué día se muestra.');
    if (datos.ends_on && datos.ends_on < datos.starts_on) return mostrarAviso(aviso, 'error', 'La fecha final no puede ser anterior a la inicial.');
    return trabajando(guardar, async () => {
      let nueva = null;
      try {
        if (archivo) {
          nueva = await api.subirArchivo('promociones', await prepararFoto(archivo, 1200));
          datos.image_path = nueva;
        } else if (quitar) {
          datos.image_path = null;
        }
        if (nuevo) await api.crearPromo({ ...datos, salon_id: ctx.salonId });
        else await api.editarPromo(p.id, datos);
        // La foto anterior se borra solo cuando el cambio ya quedó guardado.
        if (p?.image_path && (nueva || quitar)) await api.borrarArchivo(p.image_path);
        vent.cerrar();
        const e = estado({ ...p, ...datos });
        toast(nuevo ? `Promoción creada · ${e.texto}.` : `Promoción actualizada · ${e.texto}.`);
        ctx.recargar();
      } catch (err) {
        if (nueva) await api.borrarArchivo(nueva);
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
}

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  if (!silencioso) accion.append(boton('Nueva promoción', { clase: 'btn btn--sm', ico: I.mas, onclick: () => formulario(ctx) }));
  const [promos] = await Promise.all([api.promociones(), ctx.servicios.length ? null : ctx.recargarBase()]);
  const hoy = hoyYmd();
  const enWeb = promos.filter((p) => estado(p, hoy).clase === 'confirmed');
  const nombreServicio = (id) => ctx.servicios.find((s) => s.id === id)?.name;

  const resumen = el(
    'div',
    { class: 'aviso aviso--info gal-resumen' },
    el(
      'p',
      {},
      enWeb.length
        ? `${enWeb.length === 1 ? 'Hay 1 promoción' : `Hay ${enWeb.length} promociones`} en la web ahora. `
        : 'Ahora no hay promociones en la web: el inicio se ve sin la franja de promoción. ',
      enWeb.length > MAX_WEB ? `La web muestra solo las ${MAX_WEB} primeras según el orden.` : ''
    ),
    el('a', { class: 'btn btn--borde btn--sm', href: '/', target: '_blank', rel: 'noopener' }, 'Ver el inicio')
  );

  const tarjetas = promos.map((p) => {
    const e = estado(p, hoy);
    const src = api.urlFoto(p.image_path);
    const destino =
      p.cta === 'reservar' ? (p.service_id ? `Reserva: ${nombreServicio(p.service_id) || 'servicio'}` : BOTONES.reservar) : BOTONES[p.cta];
    return el(
      'li',
      { class: `promo-admin${p.active ? '' : ' fila--inactiva'}` },
      src
        ? el('img', { class: 'promo-admin__foto', src, alt: '', loading: 'lazy' })
        : el('div', { class: 'promo-admin__foto promo-admin__foto--sin' }, p.highlight || ''),
      el(
        'div',
        { class: 'promo-admin__info' },
        el('div', { class: 'promo-admin__fila' }, el('strong', {}, p.title), el('span', { class: `badge badge--${e.clase}` }, e.texto)),
        p.body ? el('p', { class: 'sub' }, p.body) : null,
        el(
          'p',
          { class: 'promo-admin__meta' },
          el('span', {}, vigencia(p)),
          p.highlight ? el('span', {}, `Sello: ${p.highlight}`) : null,
          el('span', {}, `Botón: ${destino}`)
        )
      ),
      el(
        'div',
        { class: 'promo-admin__acciones' },
        el('input', {
          type: 'checkbox',
          class: 'switch',
          checked: p.active,
          'aria-label': `Activa: ${p.title}`,
          title: 'Activa',
          onchange: async (ev) => {
            const valor = ev.target.checked;
            try {
              await api.editarPromo(p.id, { active: valor });
              toast(valor ? 'Promoción activada.' : 'Promoción pausada.');
              ctx.recargar();
            } catch (err) {
              ev.target.checked = !valor;
              toast(err.message, 'error');
            }
          },
        }),
        boton('', { clase: 'icon-btn', ico: I.editar, titulo: `Editar: ${p.title}`, onclick: () => formulario(ctx, p) }),
        boton('', {
          clase: 'icon-btn icon-btn--peligro',
          ico: I.borrar,
          titulo: `Borrar: ${p.title}`,
          onclick: async () => {
            const ok = await confirmar({ titulo: '¿Borrar esta promoción?', texto: `"${p.title}" se quita de la web. Si solo quieres ocultarla un tiempo, usa el interruptor para pausarla.`, si: 'Sí, borrar', peligro: true });
            if (!ok) return;
            try {
              await api.borrarPromo(p);
              toast('Promoción borrada.');
              ctx.recargar();
            } catch (err) {
              toast(err.message, 'error');
            }
          },
        })
      )
    );
  });

  vaciar(raiz).append(
    resumen,
    promos.length
      ? el('ul', { class: 'promo-lista' }, tarjetas)
      : el(
          'section',
          { class: 'tarjeta' },
          vacio(
            'Crea una promoción de temporada: aparece en el inicio de la web entre las fechas que elijas y se quita sola al terminar.',
            boton('Nueva promoción', { clase: 'btn btn--sm', ico: I.mas, onclick: () => formulario(ctx) })
          )
        )
  );
}
