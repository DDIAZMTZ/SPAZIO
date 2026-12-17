// Ventana flotante para agendar sin cuenta: Servicio → Fecha y hora → Tus datos → Confirmar → Código.
// Todo texto entra como texto (sin innerHTML). La base de datos vuelve a validar todo.
import { configurado } from './lib/supabase.js';
import { el, vaciar, mostrarAviso } from './lib/dom.js';
import { logoSrc } from './lib/marca.js';
import * as v from './lib/validate.js';
import {
  precio, duracion, hora, hoyYmd, sumarDias, diaCorto, diaNum, mesCorto, fechaLarga,
  horaNum, diaSemana, ymdDe, mesAnio, telVisible,
} from './lib/format.js';

const cfg = window.APP_CONFIG || {};
const waSalon = String(cfg.whatsapp || '').replace(/\D/g, '');
const DIAS_VISIBLES = 30;
// Las horas libres cambian mientras la persona decide (otra clienta reserva, el salón bloquea):
// pasado este tiempo se vuelven a pedir antes de mostrarlas o de confirmar.
const FRESCO_MS = 30_000;
const REFRESCO_MS = 60_000;
const YA_NO_ESTA = 'La hora que habías elegido ya no está disponible. Elige otra, por favor.';
const PASOS = ['Servicio', 'Fecha y hora', 'Tus datos', 'Confirmar'];
// Foto de referencia de cada categoría para la lista de servicios
const FOTOS = { cabello: '/img/servicio-cabello.webp', unas: '/img/servicio-unas.webp', belleza: '/img/servicio-facial.webp' };

let api = null; // se carga al abrir por primera vez
let ui = null;
const st = {
  paso: 1,
  servicios: null,
  abiertos: null, // Set de días de la semana con atención
  categoria: 'todas',
  servicio: null,
  dia: null,
  slots: [],
  slotsEn: 0, // cuándo se cargaron las horas (ms)
  slot: null,
  datos: { nombre: '', telefono: '', direccion: '', notas: '', privacidad: false },
  resultado: null,
  cargando: false,
};

// ---------- Utilidades de interfaz ----------
const SVG = 'http://www.w3.org/2000/svg';
function icono(d, clase = 'ag-ico') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', clase);
  for (const trazo of [].concat(d)) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', trazo);
    svg.append(p);
  }
  return svg;
}
const I = {
  cerrar: 'M6 6l12 12M18 6L6 18',
  izq: 'M15 5l-7 7 7 7',
  der: 'M9 5l7 7-7 7',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  reloj: ['M12 7v5l3 2', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'],
  cal: ['M7 3v3M17 3v3M4 9h16', 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z'],
  persona: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5'],
  tel: 'M6.6 3h3l1.5 4.5-2 1.3a11 11 0 0 0 6.1 6.1l1.3-2L21 14.4v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4.6 5.2 2 2 0 0 1 6.6 3z',
  casa: ['M4 11l8-7 8 7', 'M6 10v10h12V10'],
  nota: ['M6 3h9l4 4v14H6z', 'M9 12h7M9 16h5'],
  tijera: ['M6 6a2.5 2.5 0 1 0 0 .1M6 18a2.5 2.5 0 1 0 0 .1', 'M8 7.5L20 17M8 16.5L20 7'],
};

function crearUI() {
  const cerrar = el('button', { class: 'ag__cerrar', type: 'button', 'aria-label': 'Cerrar' }, icono(I.cerrar));
  const pasos = el(
    'ol',
    { class: 'ag__pasos', 'aria-label': 'Progreso de la reserva' },
    PASOS.map((t, i) => el('li', { dataset: { paso: String(i + 1) } }, el('span', { class: 'ag__num' }, String(i + 1)), el('span', { class: 'ag__paso-txt' }, t)))
  );
  const cuerpo = el('div', { class: 'ag__cuerpo' });
  const mini = el('div', { class: 'ag__mini', 'aria-live': 'polite' });
  const atras = el('button', { class: 'btn btn--borde ag__atras', type: 'button' }, icono(I.izq), 'Atrás');
  const seguir = el('button', { class: 'btn ag__seguir', type: 'button' }, 'Continuar');
  const dialog = el(
    'dialog',
    { class: 'ag', 'aria-labelledby': 'ag-titulo' },
    el(
      'div',
      { class: 'ag__marco' },
      el(
        'header',
        { class: 'ag__cabeza' },
        el(
          'div',
          { class: 'ag__marca' },
          el('img', { src: logoSrc(), alt: '', width: '44', height: '44' }),
          el('div', {}, el('p', { class: 'ag__eyebrow' }, 'Spazio Beauty & Nails'), el('h2', { id: 'ag-titulo' }, 'Agenda tu cita'))
        ),
        cerrar
      ),
      pasos,
      cuerpo,
      el('footer', { class: 'ag__pie' }, mini, el('div', { class: 'ag__botones' }, atras, seguir))
    )
  );
  document.body.append(dialog);

  cerrar.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close(); // clic en el fondo
  });
  dialog.addEventListener('close', () => {
    if (!document.querySelector('dialog.ag[open]')) document.documentElement.classList.remove('ag-abierto');
    if (st.paso === 5) reiniciar();
  });
  atras.addEventListener('click', () => irA(st.paso - 1));
  seguir.addEventListener('click', avanzar);
  return { dialog, pasos, cuerpo, mini, atras, seguir };
}

function reiniciar() {
  Object.assign(st, { paso: 1, servicio: null, dia: null, slots: [], slotsEn: 0, slot: null, resultado: null });
  st.datos.notas = '';
}

// ---------- Navegación ----------
function irA(paso, { enfocar = true } = {}) {
  st.paso = Math.max(1, Math.min(5, paso));
  if (st.paso !== 2) st.aviso = null;
  pintar(enfocar);
}

async function avanzar() {
  if (st.cargando) return;
  if (st.paso === 1 && st.servicio) return irA(2);
  if (st.paso === 2 && st.slot) return irA(3);
  if (st.paso === 3) {
    if (validarDatos()) {
      irA(4);
      verificarSlot();
    }
    return;
  }
  if (st.paso === 4) return confirmar();
  if (st.paso === 5) ui.dialog.close();
}

function pintar(enfocar) {
  const { pasos, cuerpo, atras, seguir, dialog } = ui;
  dialog.dataset.paso = String(st.paso);
  pasos.hidden = st.paso === 5;
  pasos.querySelectorAll('li').forEach((li) => {
    const n = Number(li.dataset.paso);
    li.classList.toggle('is-hecho', n < st.paso);
    if (n === st.paso) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
    const num = li.querySelector('.ag__num');
    vaciar(num).append(n < st.paso ? icono(I.ok) : String(n));
  });

  vaciar(cuerpo);
  const vistas = { 1: vistaServicio, 2: vistaFecha, 3: vistaDatos, 4: vistaConfirmar, 5: vistaListo };
  vistas[st.paso]();
  cuerpo.scrollTop = 0;

  atras.hidden = st.paso === 1 || st.paso === 5;
  seguir.textContent = { 1: 'Continuar', 2: 'Continuar', 3: 'Revisar reserva', 4: 'Confirmar reserva', 5: 'Listo' }[st.paso];
  actualizarPie();
  if (enfocar) cuerpo.querySelector('.ag__titulo')?.focus({ preventScroll: true });
}

function actualizarPie() {
  const { mini, seguir } = ui;
  vaciar(mini);
  if (st.servicio && st.paso < 5) {
    mini.append(el('strong', {}, st.servicio.name));
    const extra = [duracion(st.servicio.duration_min)];
    if (st.slot && st.paso > 2) extra.push(`${diaCorto(st.dia)} ${diaNum(st.dia)} ${mesCorto(st.dia)} · ${hora(st.slot)}`);
    mini.append(el('span', {}, extra.join(' · ')));
  }
  seguir.disabled = st.cargando || (st.paso === 1 && !st.servicio) || (st.paso === 2 && !st.slot);
}

function titulo(texto, sub) {
  return [el('h3', { class: 'ag__titulo', tabindex: '-1' }, texto), sub ? el('p', { class: 'ag__sub' }, sub) : null];
}

function esqueleto(n, clase) {
  return el('div', { class: `ag-esqueleto ${clase}`, 'aria-hidden': 'true' }, Array.from({ length: n }, () => el('span')));
}

function errorCarga(texto, reintentar) {
  return el(
    'div',
    { class: 'ag-vacio' },
    el('p', {}, texto),
    el('button', { class: 'btn btn--sm', type: 'button', onclick: reintentar }, 'Reintentar'),
    waSalon ? el('a', { class: 'btn btn--texto', href: enlaceWa('Hola Spazio, quiero agendar una cita.'), target: '_blank', rel: 'noopener' }, 'Agendar por WhatsApp') : null
  );
}

function enlaceWa(texto) {
  return `https://wa.me/${waSalon}?text=${encodeURIComponent(texto)}`;
}

// ---------- Paso 1: servicio ----------
let catalogoEnCurso = null;
function cargarCatalogo() {
  catalogoEnCurso ??= Promise.all([api.catalogo(), api.infoSalon()])
    .then(([servicios, horario]) => {
      st.servicios = servicios || [];
      st.abiertos = new Set((horario || []).map((h) => Number(h.weekday)));
    })
    .finally(() => {
      catalogoEnCurso = null;
    });
  return catalogoEnCurso;
}

function vistaServicio() {
  const { cuerpo } = ui;
  cuerpo.append(...titulo('¿Qué servicio quieres?', 'Elige uno. Después verás los días y horas disponibles.'));

  if (!st.servicios) {
    cuerpo.append(esqueleto(5, 'ag-esqueleto--lista'));
    st.cargando = true;
    cargarCatalogo()
      .then(() => {
        st.cargando = false;
        if (st.paso === 1) pintar(false);
      })
      .catch(() => {
        st.cargando = false;
        if (st.paso !== 1) return;
        cuerpo.querySelector('.ag-esqueleto')?.replaceWith(
          errorCarga('No pudimos cargar los servicios.', () => pintar(false))
        );
      });
    return;
  }

  const cats = [];
  for (const s of st.servicios) if (!cats.some((c) => c.slug === s.category_slug)) cats.push({ slug: s.category_slug, nombre: s.category });
  if (!cats.some((c) => c.slug === st.categoria)) st.categoria = 'todas';

  const filtros = el(
    'div',
    { class: 'ag-filtros', role: 'group', 'aria-label': 'Categoría' },
    [{ slug: 'todas', nombre: 'Todos' }, ...cats].map((c) =>
      el(
        'button',
        {
          type: 'button',
          class: 'ag-filtro',
          'aria-pressed': String(st.categoria === c.slug),
          onclick: () => {
            st.categoria = c.slug;
            pintar(false);
          },
        },
        c.nombre
      )
    )
  );

  const visibles = st.servicios.filter((s) => st.categoria === 'todas' || s.category_slug === st.categoria);
  const grupos = st.categoria === 'todas' ? cats : cats.filter((c) => c.slug === st.categoria);
  const lista = el('div', { class: 'ag-servicios' });
  for (const g of grupos) {
    const items = visibles.filter((s) => s.category_slug === g.slug);
    if (!items.length) continue;
    lista.append(
      el('p', { class: 'ag-grupo' }, g.nombre),
      ...items.map((s) =>
        el(
          'button',
          {
            type: 'button',
            class: 'ag-servicio',
            'aria-pressed': String(st.servicio?.id === s.id),
            onclick: () => {
              if (st.servicio?.id !== s.id) Object.assign(st, { servicio: s, dia: null, slots: [], slot: null });
              irA(2);
            },
          },
          el('img', { class: `ag-servicio__foto ag-servicio__foto--${s.category_slug}`, src: FOTOS[s.category_slug] || '/img/servicio-esmalte.webp', alt: '', width: '58', height: '58', loading: 'lazy' }),
          el(
            'span',
            { class: 'ag-servicio__txt' },
            el('strong', {}, s.name),
            s.description ? el('span', { class: 'ag-servicio__desc' }, s.description) : null
          ),
          el(
            'span',
            { class: 'ag-servicio__meta' },
            el('span', { class: 'ag-chip' }, icono(I.reloj), duracion(s.duration_min)),
            el('span', { class: 'ag-servicio__precio' }, precio(s.price_cop))
          ),
          icono(I.der, 'ag-ico ag-servicio__flecha')
        )
      )
    );
  }
  cuerpo.append(filtros, lista);
}

// ---------- Paso 2: fecha y hora ----------
const abierto = (ymd) => !st.abiertos || st.abiertos.size === 0 || st.abiertos.has(diaSemana(ymd));

async function cargarSlots(ymd) {
  const filas = await api.disponibilidad(st.servicio.id, ymd);
  return [...new Set((filas || []).map((f) => (typeof f === 'string' ? f : Object.values(f)[0])))].sort(
    (a, b) => new Date(a) - new Date(b)
  );
}

let pedidoSlots = 0;
async function elegirDia(ymd, { buscarSiguiente = false, silencioso = false } = {}) {
  const mio = ++pedidoSlots;
  const previo = st.slot;
  if (!silencioso) {
    st.dia = ymd;
    st.slot = null;
    st.slots = null;
    st.cargando = true;
    pintar(false);
  }
  const hoy = hoyYmd();
  try {
    let dia = ymd;
    let slots = abierto(dia) ? await cargarSlots(dia) : [];
    // Al entrar al paso, salta al primer día con horarios libres
    let intentos = 0;
    while (buscarSiguiente && slots.length === 0 && intentos < 14) {
      dia = sumarDias(dia, 1);
      intentos++;
      if (dia > sumarDias(hoy, DIAS_VISIBLES - 1)) break;
      if (abierto(dia)) slots = await cargarSlots(dia);
    }
    if (mio !== pedidoSlots || st.paso !== 2) return; // llegó otra búsqueda más nueva o la persona siguió
    st.dia = slots.length ? dia : ymd;
    st.slots = slots;
    st.slotsEn = Date.now();
    st.errorSlots = false;
    if (silencioso && previo && !slots.includes(previo)) {
      st.slot = null;
      st.aviso = YA_NO_ESTA;
    }
  } catch {
    if (mio !== pedidoSlots) return;
    if (!silencioso) {
      st.slots = [];
      st.errorSlots = true;
    }
    st.slotsEn = Date.now();
  } finally {
    if (mio === pedidoSlots) {
      st.cargando = false;
      if (st.paso === 2) pintar(false);
    }
  }
}

// Comprueba que la hora elegida siga libre (al reabrir la ventana o antes de confirmar).
async function verificarSlot() {
  if (!st.slot || !st.dia || Date.now() - st.slotsEn < FRESCO_MS) return;
  const slot = st.slot;
  try {
    const slots = await cargarSlots(st.dia);
    st.slotsEn = Date.now();
    if (st.slot !== slot || st.paso < 3 || st.paso > 4) return;
    st.slots = slots;
    if (!slots.includes(slot) || new Date(slot) <= Date.now()) {
      st.slot = null;
      st.aviso = YA_NO_ESTA;
      irA(2);
    }
  } catch {
    /* sin conexión: al confirmar, la base de datos vuelve a validar */
  }
}

// Mientras la ventana está abierta en el paso de la hora, las horas se mantienen al día.
function refrescarSlots() {
  if (!ui?.dialog.open || st.paso !== 2 || !st.dia || st.cargando || document.hidden) return;
  if (st.dia < hoyYmd()) {
    Object.assign(st, { dia: null, slot: null, slots: [], slotsEn: 0 });
    pintar(false);
    return;
  }
  if (Date.now() - st.slotsEn >= FRESCO_MS) elegirDia(st.dia, { silencioso: true });
}

function vistaFecha() {
  const { cuerpo } = ui;
  cuerpo.append(...titulo('Elige el día y la hora', `${st.servicio.name} · ${duracion(st.servicio.duration_min)}`));
  if (st.aviso) {
    const aviso = el('div', { class: 'aviso', role: 'alert' });
    mostrarAviso(aviso, 'error', st.aviso);
    cuerpo.append(aviso);
  }

  const hoy = hoyYmd();
  if (st.dia && st.dia < hoy) Object.assign(st, { dia: null, slot: null, slots: [], slotsEn: 0 });
  if (!st.dia) {
    let primero = hoy;
    for (let i = 0; i < 7 && !abierto(primero); i++) primero = sumarDias(primero, 1);
    elegirDia(primero, { buscarSiguiente: true });
    return;
  }

  // Tira de días
  const tira = el('div', { class: 'ag-dias', role: 'group', 'aria-label': 'Días' });
  for (let i = 0; i < DIAS_VISIBLES; i++) {
    const ymd = sumarDias(hoy, i);
    const cerrado = !abierto(ymd);
    tira.append(
      el(
        'button',
        {
          type: 'button',
          class: 'ag-dia',
          'aria-pressed': String(ymd === st.dia),
          'aria-label': `${fechaLarga(ymd)}${cerrado ? ', cerrado' : ''}`,
          disabled: cerrado,
          dataset: { ymd },
          onclick: () => elegirDia(ymd),
        },
        el('span', { class: 'ag-dia__sem' }, i === 0 ? 'Hoy' : diaCorto(ymd)),
        el('span', { class: 'ag-dia__num' }, diaNum(ymd)),
        el('span', { class: 'ag-dia__mes' }, mesCorto(ymd))
      )
    );
  }
  const mover = (dir) => tira.scrollBy({ left: dir * tira.clientWidth * 0.8, behavior: 'smooth' });
  const calendario = el(
    'div',
    { class: 'ag-cal' },
    el(
      'div',
      { class: 'ag-cal__barra' },
      el('p', { class: 'ag-cal__mes' }, mesAnio(st.dia)),
      el(
        'div',
        { class: 'ag-cal__flechas' },
        el('button', { type: 'button', class: 'ag-flecha', 'aria-label': 'Días anteriores', onclick: () => mover(-1) }, icono(I.izq)),
        el('button', { type: 'button', class: 'ag-flecha', 'aria-label': 'Días siguientes', onclick: () => mover(1) }, icono(I.der))
      )
    ),
    tira
  );
  cuerpo.append(calendario);
  requestAnimationFrame(() => {
    const sel = tira.querySelector('[aria-pressed="true"]');
    if (sel) tira.scrollLeft = sel.offsetLeft - tira.clientWidth / 2 + sel.clientWidth / 2;
  });

  const zona = el('div', { class: 'ag-horas', 'aria-live': 'polite' });
  cuerpo.append(el('p', { class: 'ag-fecha-larga' }, icono(I.cal), fechaLarga(st.dia)), zona);

  if (st.slots === null) {
    zona.append(el('p', { class: 'ag-cargando' }, 'Buscando horarios libres…'), esqueleto(8, 'ag-esqueleto--horas'));
    return;
  }
  if (st.errorSlots) {
    zona.append(errorCarga('No pudimos cargar los horarios.', () => elegirDia(st.dia)));
    return;
  }
  const ahora = Date.now();
  const vigentes = st.slots.filter((s) => new Date(s).getTime() > ahora);
  // Si pasó un rato desde que se cargaron (volvió de "Tus datos", reabrió la ventana), se piden de nuevo.
  if (!st.cargando && ahora - st.slotsEn >= FRESCO_MS) window.setTimeout(refrescarSlots, 0);
  if (vigentes.length === 0) {
    zona.append(
      el(
        'div',
        { class: 'ag-vacio' },
        el('p', {}, abierto(st.dia) ? 'No quedan horarios libres este día.' : 'Este día el salón está cerrado.'),
        el(
          'button',
          { class: 'btn btn--sm btn--borde', type: 'button', onclick: () => elegirDia(sumarDias(st.dia, 1), { buscarSiguiente: true }) },
          'Ver el siguiente día disponible'
        )
      )
    );
    return;
  }

  const franjas = [
    ['Mañana', (h) => h < 12],
    ['Tarde', (h) => h >= 12 && h < 17],
    ['Noche', (h) => h >= 17],
  ];
  for (const [nombre, cond] of franjas) {
    const deFranja = vigentes.filter((s) => cond(horaNum(s)));
    if (!deFranja.length) continue;
    zona.append(
      el('p', { class: 'ag-grupo' }, nombre),
      el(
        'div',
        { class: 'ag-slots' },
        deFranja.map((s) =>
          el(
            'button',
            {
              type: 'button',
              class: 'ag-slot',
              'aria-pressed': String(st.slot === s),
              onclick: (e) => {
                st.slot = s;
                st.aviso = null;
                zona.querySelectorAll('.ag-slot').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
                actualizarPie();
                window.setTimeout(() => st.paso === 2 && st.slot === s && irA(3), 220);
              },
            },
            hora(s)
          )
        )
      )
    );
  }
}

// ---------- Paso 3: datos ----------
function campo({ id, etiqueta, ico, input, ayuda }) {
  return el(
    'div',
    { class: 'campo ag-campo' },
    el('label', { for: id }, etiqueta),
    el('div', { class: 'ag-campo__caja' }, icono(ico), input),
    ayuda ? el('span', { class: 'ayuda', id: `${id}-ayuda` }, ayuda) : null
  );
}

function vistaDatos() {
  const { cuerpo } = ui;
  const d = st.datos;
  cuerpo.append(...titulo('Tus datos', 'Los usamos solo para confirmar y gestionar tu cita.'));
  const aviso = el('div', { class: 'aviso', role: 'alert', hidden: true, dataset: { aviso: '' } });

  const nombre = el('input', { id: 'ag-nombre', name: 'nombre', type: 'text', autocomplete: 'name', required: true, maxlength: '120', value: d.nombre, placeholder: 'Nombre y apellido' });
  const tel = el('input', { id: 'ag-tel', name: 'telefono', type: 'tel', autocomplete: 'tel', inputmode: 'tel', required: true, maxlength: '16', value: d.telefono, placeholder: '300 123 4567', 'aria-describedby': 'ag-tel-ayuda' });
  const dir = el('input', { id: 'ag-dir', name: 'direccion', type: 'text', autocomplete: 'street-address', required: true, maxlength: '200', value: d.direccion, placeholder: 'Calle, número y barrio' });
  const notas = el('textarea', { id: 'ag-notas', name: 'notas', rows: '2', maxlength: '300', placeholder: 'Ej.: largo del cabello, diseño de uñas, alergias…' });
  notas.value = d.notas;
  const priv = el('input', { type: 'checkbox', name: 'privacidad', required: true, checked: d.privacidad });

  const guardar = (e) => {
    Object.assign(d, { nombre: nombre.value, telefono: tel.value, direccion: dir.value, notas: notas.value, privacidad: priv.checked });
    // Al corregir un campo se quita la marca de error
    if (e?.target?.getAttribute('aria-invalid') === 'true') e.target.setAttribute('aria-invalid', 'false');
    if (e && !aviso.hidden) mostrarAviso(aviso, 'error', '');
  };
  const form = el(
    'form',
    { class: 'form ag-form', novalidate: true, onsubmit: (e) => (e.preventDefault(), avanzar()), oninput: guardar, onchange: guardar },
    aviso,
    campo({ id: 'ag-nombre', etiqueta: 'Nombre completo', ico: I.persona, input: nombre }),
    campo({ id: 'ag-tel', etiqueta: 'Celular (WhatsApp)', ico: I.tel, input: tel, ayuda: 'Te escribiremos a este número para confirmar tu cita.' }),
    campo({ id: 'ag-dir', etiqueta: 'Dirección', ico: I.casa, input: dir }),
    el(
      'div',
      { class: 'campo ag-campo' },
      el('label', { for: 'ag-notas' }, 'Notas para el salón ', el('span', { class: 'ag-opcional' }, '(opcional)')),
      el('div', { class: 'ag-campo__caja ag-campo__caja--area' }, icono(I.nota), notas)
    ),
    el(
      'label',
      { class: 'check' },
      priv,
      el('span', {}, 'Acepto la ', el('a', { href: '/privacidad', target: '_blank', rel: 'noopener' }, 'política de tratamiento de datos'), ' (Ley 1581 de 2012).')
    ),
    el('button', { type: 'submit', hidden: true, tabindex: '-1' }, 'Continuar')
  );
  cuerpo.append(form);
}

function validarDatos() {
  const form = ui.cuerpo.querySelector('.ag-form');
  if (!form) return false;
  const aviso = form.querySelector('[data-aviso]');
  const n = form.elements.nombre;
  const t = form.elements.telefono;
  const di = form.elements.direccion;
  const p = form.elements.privacidad;
  const errores = [];
  if (!v.marcar(n, Boolean(v.nombre(n.value)))) errores.push([n, 'Escribe tu nombre completo.']);
  if (!v.marcar(t, Boolean(v.telefono(t.value)))) errores.push([t, 'Escribe un celular válido, por ejemplo 300 123 4567.']);
  const dirOk = di.value.replace(/\s+/g, ' ').trim().length >= 5;
  if (!v.marcar(di, dirOk)) errores.push([di, 'Escribe tu dirección (mínimo 5 caracteres).']);
  if (!p.checked) errores.push([p, 'Debes aceptar la política de tratamiento de datos.']);
  if (errores.length) {
    mostrarAviso(aviso, 'error', errores[0][1]);
    errores[0][0].focus();
    return false;
  }
  mostrarAviso(aviso, 'error', '');
  return true;
}

// ---------- Paso 4: confirmar ----------
function fila(ico, etiqueta, valor) {
  return el('div', { class: 'ag-fila' }, icono(ico), el('dt', {}, etiqueta), el('dd', {}, valor));
}

function vistaConfirmar() {
  const { cuerpo } = ui;
  const d = st.datos;
  cuerpo.append(...titulo('Revisa y confirma', 'Verifica que todo esté bien antes de enviar tu reserva.'));
  const aviso = el('div', { class: 'aviso', role: 'alert', hidden: true, dataset: { aviso: '' } });
  const fin = new Date(new Date(st.slot).getTime() + st.servicio.duration_min * 60000).toISOString();
  cuerpo.append(
    aviso,
    el(
      'div',
      { class: 'ag-resumen' },
      el(
        'div',
        { class: 'ag-resumen__cita' },
        el('p', { class: 'ag-resumen__servicio' }, st.servicio.name),
        el('p', { class: 'ag-resumen__cuando' }, fechaLarga(st.dia)),
        el('p', { class: 'ag-resumen__hora' }, `${hora(st.slot)} – ${hora(fin)}`),
        el('p', { class: 'ag-resumen__precio' }, `${duracion(st.servicio.duration_min)} · ${precio(st.servicio.price_cop)}`),
        el('button', { type: 'button', class: 'btn btn--texto', onclick: () => irA(2) }, 'Cambiar fecha u hora')
      ),
      el(
        'dl',
        { class: 'ag-resumen__datos' },
        fila(I.persona, 'Nombre', v.nombre(d.nombre)),
        fila(I.tel, 'Celular', telVisible(v.telefono(d.telefono))),
        fila(I.casa, 'Dirección', d.direccion.trim()),
        d.notas.trim() ? fila(I.nota, 'Notas', d.notas.trim()) : null
      ),
      el('button', { type: 'button', class: 'btn btn--texto', onclick: () => irA(3) }, 'Editar mis datos')
    ),
    el('p', { class: 'ag-letra' }, 'El pago se hace en el salón al terminar tu servicio. Si necesitas cambiar o cancelar, escríbenos con tu código de reserva.')
  );
}

async function confirmar() {
  const aviso = ui.cuerpo.querySelector('[data-aviso]');
  st.cargando = true;
  ui.seguir.classList.add('is-cargando');
  ui.seguir.textContent = 'Reservando…';
  actualizarPie();
  try {
    const d = st.datos;
    st.resultado = await api.reservar({
      serviceId: st.servicio.id,
      startISO: st.slot,
      nombre: v.nombre(d.nombre),
      telefono: v.telefono(d.telefono),
      direccion: d.direccion.replace(/\s+/g, ' ').trim(),
      notas: d.notas.trim(),
    });
    st.cargando = false;
    ui.seguir.classList.remove('is-cargando');
    irA(5);
  } catch (err) {
    st.cargando = false;
    ui.seguir.classList.remove('is-cargando');
    if (err.codigo === 'horario_ocupado') {
      st.aviso = err.message;
      const dia = st.dia;
      irA(2);
      elegirDia(dia);
      return;
    }
    if (['nombre_invalido', 'telefono_invalido', 'direccion_invalida', 'privacidad_requerida'].includes(err.codigo)) {
      irA(3);
      mostrarAviso(ui.cuerpo.querySelector('[data-aviso]'), 'error', err.message);
      return;
    }
    ui.seguir.textContent = 'Confirmar reserva';
    actualizarPie();
    mostrarAviso(aviso, 'error', err.message);
  }
}

// ---------- Paso 5: listo ----------
function archivoIcs(r) {
  const f = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s) => String(s).replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  const texto = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spazio Beauty & Nails//Reservas//ES', 'BEGIN:VEVENT',
    `UID:${r.code}@spazio`, `DTSTAMP:${f(new Date().toISOString())}`, `DTSTART:${f(r.starts_at)}`, `DTEND:${f(r.ends_at)}`,
    `SUMMARY:${esc(`${r.service_name} · Spazio Beauty & Nails`)}`,
    `DESCRIPTION:${esc(`Código de reserva: ${r.code}`)}`,
    `LOCATION:${esc('Calle 1 #19C-66, Los Corales, Valledupar')}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Cita en Spazio', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  return URL.createObjectURL(new Blob([texto], { type: 'text/calendar;charset=utf-8' }));
}

function vistaListo() {
  const { cuerpo } = ui;
  const r = st.resultado;
  const tel = telVisible(v.telefono(st.datos.telefono));
  const ymd = ymdDe(r.starts_at);
  const mensaje = `Hola Spazio, hice una reserva. Código ${r.code}: ${r.service_name}, ${fechaLarga(ymd)} a las ${hora(r.starts_at)}`;
  cuerpo.append(
    el(
      'div',
      { class: 'ag-listo' },
      el('div', { class: 'ag-listo__sello' }, icono(I.ok)),
      el('h3', { class: 'ag__titulo', tabindex: '-1' }, '¡Tu reserva quedó registrada!'),
      el('p', { class: 'ag__sub' }, `Gracias, ${v.nombre(st.datos.nombre).split(' ')[0]}. Tu horario ya está apartado.`),
      el('div', { class: 'ag-codigo' }, el('span', {}, 'Código de reserva'), el('strong', {}, r.code)),
      el(
        'dl',
        { class: 'ag-resumen__datos ag-listo__datos' },
        fila(I.tijera, 'Servicio', r.service_name),
        fila(I.cal, 'Fecha', fechaLarga(ymd)),
        fila(I.reloj, 'Hora', `${hora(r.starts_at)} – ${hora(r.ends_at)}`),
        fila(I.casa, 'Lugar', 'Calle 1 #19C-66, Los Corales, Valledupar')
      ),
      el('p', { class: 'aviso aviso--info' }, `Nuestro equipo te escribirá al ${tel} para confirmar tu cita. Si necesitas reagendarla o cancelarla, entra a Mis reservas con tu nombre y tu celular.`),
      el(
        'div',
        { class: 'ag-listo__acciones' },
        el('a', { class: 'btn btn--borde', href: archivoIcs(r), download: `cita-spazio-${r.code}.ics` }, icono(I.cal), 'Agregar a mi calendario'),
        el('a', { class: 'btn btn--borde', href: '/ingresar#mis-reservas' }, 'Ver mis reservas'),
        waSalon ? el('a', { class: 'btn btn--whatsapp', href: enlaceWa(mensaje), target: '_blank', rel: 'noopener' }, 'Escribir por WhatsApp') : null
      )
    )
  );
}

// ---------- Entrada pública ----------
let cssListo = null;
function cargarCss() {
  if (!cssListo) {
    cssListo = new Promise((resolve) => {
      if (document.querySelector('link[data-agendar-css]')) return resolve();
      const link = el('link', { rel: 'stylesheet', href: '/css/agendar.css', dataset: { agendarCss: '' } });
      link.addEventListener('load', resolve);
      link.addEventListener('error', resolve);
      document.head.append(link);
    });
  }
  return cssListo;
}

let refrescoActivo = false;
export async function abrirAgendar({ categoria, servicio } = {}) {
  await cargarCss();
  if (!ui) ui = crearUI();
  if (!configurado) {
    vaciar(ui.cuerpo).append(
      ...titulo('Agenda por WhatsApp', 'La reserva en línea no está disponible en este momento.'),
      waSalon ? el('a', { class: 'btn btn--whatsapp', href: enlaceWa('Hola Spazio, quiero agendar una cita.'), target: '_blank', rel: 'noopener' }, 'Escribir por WhatsApp') : null
    );
    ui.dialog.showModal();
    return;
  }
  if (!api) api = await import('./api/citas.js');
  if (st.paso === 5) reiniciar();
  if (categoria) st.categoria = categoria;
  if (servicio && st.paso === 1) {
    // Preselección desde /servicios: se resuelve cuando cargue el catálogo
    st.preServicio = servicio;
  }
  document.documentElement.classList.add('ag-abierto');
  ui.dialog.showModal();
  pintar(true);
  if (!refrescoActivo) {
    refrescoActivo = true;
    window.setInterval(refrescarSlots, REFRESCO_MS);
    document.addEventListener('visibilitychange', refrescarSlots);
  }
  if (st.paso === 3 || st.paso === 4) verificarSlot();
  if (st.preServicio) {
    const id = st.preServicio;
    const esperar = async () => {
      if (!st.servicios) await cargarCatalogo().catch(() => {});
      const s = st.servicios?.find((x) => x.id === id);
      st.preServicio = null;
      if (s && st.paso === 1) {
        Object.assign(st, { servicio: s, categoria: s.category_slug, dia: null, slots: [], slot: null });
        irA(2);
      }
    };
    esperar();
  }
}
