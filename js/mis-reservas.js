// Mis reservas: el cliente consulta, reagenda o cancela sus citas con su nombre y su celular.
// Sin contraseña y sin guardar nada en el navegador. La base de datos verifica cada operación.
import { configurado } from './lib/supabase.js';
import { el, vaciar, mostrarAviso } from './lib/dom.js';
import { logoSrc } from './lib/marca.js';
import * as v from './lib/validate.js';
import {
  hora, hoyYmd, sumarDias, diaCorto, diaNum, mesCorto, fechaLarga, horaNum, diaSemana, ymdDe, mesAnio,
  duracion, ESTADOS,
} from './lib/format.js';

const cfg = window.APP_CONFIG || {};
const waSalon = String(cfg.whatsapp || '').replace(/\D/g, '');
const DIAS_VISIBLES = 30;
let raiz = null; // contenedor donde se pinta (página /ingresar o ventana de Ingresar)

let api = null;
const st = { nombre: '', telefono: '', citas: [], abiertos: null };

// ---------- Íconos ----------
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
};

const enlaceWa = (texto) => `https://wa.me/${waSalon}?text=${encodeURIComponent(texto)}`;
const primerNombre = (n) => n.split(' ')[0];
// Cierra una frase con punto sin duplicarlo (las horas ya terminan en «a. m.»)
const frase = (t) => (t.endsWith('.') ? t : `${t}.`);

// ---------- Formulario de acceso ----------
function vistaFormulario(aviso) {
  const form = el(
    'form',
    { class: 'form mr-form', novalidate: true },
    el(
      'div',
      { class: 'campo' },
      el('label', { for: 'mr-nombre' }, 'Nombre'),
      el('input', { id: 'mr-nombre', name: 'nombre', autocomplete: 'name', required: true, maxlength: '120', value: st.nombre }),
      el('span', { class: 'ayuda' }, 'El mismo con el que hiciste la reserva.')
    ),
    el(
      'div',
      { class: 'campo' },
      el('label', { for: 'mr-tel' }, 'Celular'),
      el('input', {
        id: 'mr-tel', name: 'telefono', type: 'tel', inputmode: 'tel', autocomplete: 'tel', required: true,
        maxlength: '20', placeholder: '300 123 4567', value: st.telefono,
      })
    ),
    el('div', { class: 'aviso', role: 'alert', hidden: true, dataset: { aviso: '' } }),
    el('button', { class: 'btn btn--lg', type: 'submit' }, 'Ver mis reservas')
  );
  const avisoEl = form.querySelector('[data-aviso]');
  if (aviso) mostrarAviso(avisoEl, aviso[0], aviso[1]);
  form.addEventListener('input', (e) => {
    e.target.setAttribute('aria-invalid', 'false');
    mostrarAviso(avisoEl, 'error', '');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = form.elements.nombre;
    const t = form.elements.telefono;
    const nombre = v.nombre(n.value);
    const tel = v.telefono(t.value);
    if (!v.marcar(n, Boolean(nombre))) return mostrarAviso(avisoEl, 'error', 'Escribe tu nombre.'), n.focus();
    if (!v.marcar(t, Boolean(tel))) return mostrarAviso(avisoEl, 'error', 'Escribe un celular válido, por ejemplo 300 123 4567.'), t.focus();
    const boton = form.querySelector('button[type=submit]');
    boton.disabled = true;
    boton.textContent = 'Buscando…';
    try {
      api ??= await import('./api/citas.js');
      const citas = await api.misReservas(nombre, tel);
      Object.assign(st, { nombre, telefono: tel, citas: citas || [] });
      if (!st.citas.length) {
        mostrarAviso(
          avisoEl,
          'info',
          'No encontramos reservas con ese nombre y ese celular. Usa los mismos datos con los que reservaste.'
        );
        return;
      }
      vistaLista();
    } catch (err) {
      mostrarAviso(avisoEl, 'error', err.message);
    } finally {
      boton.disabled = false;
      boton.textContent = 'Ver mis reservas';
    }
  });
  vaciar(raiz).append(form);
}

// ---------- Lista de citas ----------
async function recargar(aviso) {
  try {
    st.citas = (await api.misReservas(st.nombre, st.telefono)) || [];
    vistaLista(aviso);
  } catch (err) {
    vistaLista(['error', err.message]);
  }
}

function salir() {
  Object.assign(st, { nombre: '', telefono: '', citas: [] });
  vistaFormulario();
  raiz.querySelector('input')?.focus();
}

function vistaLista(aviso) {
  const ahora = Date.now();
  const proximas = st.citas.filter((c) => ['pending', 'confirmed', 'in_service'].includes(c.status) && new Date(c.ends_at) > ahora);
  const anteriores = st.citas.filter((c) => !proximas.includes(c));

  const cabeza = el(
    'div',
    { class: 'mr-hola' },
    el('p', {}, el('strong', {}, `Hola, ${primerNombre(st.nombre)}`), el('span', {}, `Celular terminado en ${st.telefono.slice(-4)}`)),
    el('button', { class: 'btn btn--texto', type: 'button', onclick: salir }, 'Salir')
  );
  const avisoEl = el('div', { class: 'aviso', role: 'status', hidden: true });
  if (aviso) mostrarAviso(avisoEl, aviso[0], aviso[1]);

  const lista = (citas) => el('ul', { class: 'mr-lista' }, citas.map(tarjeta));
  vaciar(raiz).append(
    ...[
      cabeza,
      avisoEl,
      el('h3', { class: 'mr-subtitulo' }, 'Próximas citas'),
      proximas.length ? lista(proximas) : el('p', { class: 'mr-vacio' }, 'No tienes citas próximas.'),
      el('a', { class: 'btn btn--borde mr-nueva', href: '/reservar' }, 'Agendar otra cita'),
      anteriores.length ? el('details', { class: 'mr-anteriores' }, el('summary', {}, `Citas anteriores y canceladas (${anteriores.length})`), lista(anteriores)) : null,
    ].filter(Boolean)
  );
}

function tarjeta(c) {
  const ymd = ymdDe(c.starts_at);
  const activa = ['pending', 'confirmed'].includes(c.status) && new Date(c.starts_at) > Date.now();
  const acciones = el('div', { class: 'mr-cita__acciones' });
  if (c.can_change) {
    acciones.append(
      el('button', { class: 'btn btn--sm', type: 'button', onclick: () => abrirReagendar(c) }, 'Reagendar'),
      el('button', { class: 'btn btn--sm btn--borde', type: 'button', onclick: () => confirmarCancelacion(c) }, 'Cancelar cita')
    );
  } else if (activa) {
    acciones.append(
      el('p', { class: 'mr-nota' }, `Faltan menos de ${c.cancel_hours} horas: para cambiarla escríbenos.`),
      waSalon
        ? el(
            'a',
            { class: 'btn btn--sm btn--whatsapp', href: enlaceWa(`Hola Spazio, necesito cambiar mi cita ${c.code}.`), target: '_blank', rel: 'noopener' },
            'Escribir por WhatsApp'
          )
        : null
    );
  }
  return el(
    'li',
    { class: `mr-cita mr-cita--${c.status}` },
    el(
      'div',
      { class: 'mr-cita__fecha', 'aria-hidden': 'true' },
      el('span', {}, diaCorto(ymd)),
      el('strong', {}, diaNum(ymd)),
      el('span', {}, mesCorto(ymd))
    ),
    el(
      'div',
      { class: 'mr-cita__info' },
      el('h4', {}, c.service_name),
      el('p', { class: 'mr-cita__cuando' }, `${fechaLarga(ymd)}, ${hora(c.starts_at)} – ${hora(c.ends_at)}`),
      el(
        'p',
        { class: 'mr-cita__meta' },
        el('span', { class: `estado estado--${c.status}` }, ESTADOS[c.status] || c.status),
        el('span', { class: 'mr-cita__codigo' }, `Código ${c.code}`)
      ),
      acciones.childElementCount ? acciones : null
    )
  );
}

// ---------- Ventanas ----------
let cssListo = null;
function cargarCss() {
  cssListo ??= new Promise((resolve) => {
    const link = el('link', { rel: 'stylesheet', href: '/css/agendar.css' });
    link.addEventListener('load', resolve);
    link.addEventListener('error', resolve);
    document.head.append(link);
  });
  return cssListo;
}

function ventana(tituloTexto, { angosta = false } = {}) {
  const cuerpo = el('div', { class: 'ag__cuerpo' });
  const pie = el('footer', { class: 'ag__pie' });
  const cerrar = el('button', { class: 'ag__cerrar', type: 'button', 'aria-label': 'Cerrar' }, icono(I.cerrar));
  const dialog = el(
    'dialog',
    { class: `ag mr-ventana${angosta ? ' mr-ventana--angosta' : ''}`, 'aria-labelledby': 'mr-v-titulo' },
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
          el('div', {}, el('p', { class: 'ag__eyebrow' }, 'Mis reservas'), el('h2', { id: 'mr-v-titulo' }, tituloTexto))
        ),
        cerrar
      ),
      cuerpo,
      pie
    )
  );
  document.body.append(dialog);
  cerrar.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (!document.querySelector('dialog.ag[open]')) document.documentElement.classList.remove('ag-abierto');
  });
  document.documentElement.classList.add('ag-abierto');
  dialog.showModal();
  return { dialog, cuerpo, pie };
}

// ---------- Cancelar ----------
async function confirmarCancelacion(c) {
  await cargarCss();
  const ymd = ymdDe(c.starts_at);
  const { dialog, cuerpo, pie } = ventana('Cancelar cita', { angosta: true });
  const aviso = el('div', { class: 'aviso', role: 'alert', hidden: true });
  cuerpo.append(
    el('h3', { class: 'ag__titulo', tabindex: '-1' }, '¿Cancelamos esta cita?'),
    el('p', { class: 'ag__sub' }, `${frase(`${c.service_name}, ${fechaLarga(ymd)} a las ${hora(c.starts_at)}`)} El horario queda libre para otra persona.`),
    aviso
  );
  const volver = el('button', { class: 'btn btn--borde', type: 'button', onclick: () => dialog.close() }, 'Volver');
  const si = el('button', { class: 'btn mr-peligro', type: 'button' }, 'Sí, cancelar cita');
  pie.append(el('div', { class: 'ag__botones' }, volver, si));
  cuerpo.querySelector('.ag__titulo').focus();
  si.addEventListener('click', async () => {
    si.disabled = volver.disabled = true;
    si.textContent = 'Cancelando…';
    try {
      await api.cancelarMiCita(c.code, st.nombre, st.telefono);
      dialog.close();
      recargar(['ok', `Cancelamos tu cita de ${c.service_name} del ${fechaLarga(ymd)}.`]);
    } catch (err) {
      mostrarAviso(aviso, 'error', err.message);
      si.disabled = volver.disabled = false;
      si.textContent = 'Sí, cancelar cita';
    }
  });
}

// ---------- Reagendar ----------
const abierto = (ymd) => !st.abiertos || st.abiertos.size === 0 || st.abiertos.has(diaSemana(ymd));

async function abrirReagendar(c) {
  await cargarCss();
  const { dialog, cuerpo, pie } = ventana('Reagendar cita');
  const r = { dia: null, slots: null, slot: null, error: false, aviso: null, guardando: false, hecho: null };
  const mini = el('div', { class: 'ag__mini', 'aria-live': 'polite' });
  const volver = el('button', { class: 'btn btn--borde ag__atras', type: 'button', onclick: () => dialog.close() }, 'Volver');
  const seguir = el('button', { class: 'btn ag__seguir', type: 'button' }, 'Confirmar cambio');
  pie.append(mini, el('div', { class: 'ag__botones' }, volver, seguir));

  const pintarPie = () => {
    vaciar(mini).append(
      el('strong', {}, c.service_name),
      el('span', {}, r.slot ? `Nueva hora: ${diaCorto(r.dia)} ${diaNum(r.dia)} ${mesCorto(r.dia)}, ${hora(r.slot)}` : duracion(c.duration_min))
    );
    seguir.disabled = !r.slot || r.guardando;
  };

  const cargarSlots = async (ymd) => {
    const filas = await api.disponibilidad(c.service_id, ymd);
    return [...new Set((filas || []).map((f) => (typeof f === 'string' ? f : Object.values(f)[0])))]
      .filter((s) => s !== c.starts_at)
      .sort((a, b) => new Date(a) - new Date(b));
  };

  const elegirDia = async (ymd, buscarSiguiente = false) => {
    Object.assign(r, { dia: ymd, slots: null, slot: null, error: false });
    pintar();
    const hoy = hoyYmd();
    try {
      let dia = ymd;
      let slots = abierto(dia) ? await cargarSlots(dia) : [];
      for (let i = 0; buscarSiguiente && !slots.length && i < 14; i++) {
        dia = sumarDias(dia, 1);
        if (dia > sumarDias(hoy, DIAS_VISIBLES - 1)) break;
        if (abierto(dia)) slots = await cargarSlots(dia);
      }
      if (r.dia !== ymd) return;
      r.dia = slots.length ? dia : ymd;
      r.slots = slots;
    } catch {
      r.slots = [];
      r.error = true;
    }
    pintar();
  };

  function pintar() {
    vaciar(cuerpo);
    pintarPie();
    if (r.hecho) {
      const ymd = ymdDe(r.hecho.starts_at);
      pie.hidden = true;
      cuerpo.append(
        el(
          'div',
          { class: 'ag-listo' },
          el('div', { class: 'ag-listo__sello' }, icono(I.ok)),
          el('h3', { class: 'ag__titulo', tabindex: '-1' }, 'Tu cita quedó reagendada'),
          el('p', { class: 'ag__sub' }, frase(`${r.hecho.service_name}, ${fechaLarga(ymd)} a las ${hora(r.hecho.starts_at)}`)),
          el('div', { class: 'ag-codigo' }, el('span', {}, 'Código de reserva'), el('strong', {}, r.hecho.code)),
          el('p', { class: 'aviso aviso--info' }, 'Nuestro equipo te escribirá por WhatsApp para confirmar el nuevo horario.'),
          el('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Listo')
        )
      );
      cuerpo.querySelector('.ag__titulo').focus();
      return;
    }
    const actual = ymdDe(c.starts_at);
    cuerpo.append(
      el('h3', { class: 'ag__titulo', tabindex: '-1' }, 'Elige el nuevo día y la nueva hora'),
      el('p', { class: 'ag__sub' }, frase(`Tu cita actual: ${fechaLarga(actual)} a las ${hora(c.starts_at)}`))
    );
    if (r.aviso) {
      const a = el('div', { class: 'aviso', role: 'alert' });
      mostrarAviso(a, 'error', r.aviso);
      cuerpo.append(a);
    }
    const hoy = hoyYmd();
    const tira = el('div', { class: 'ag-dias', role: 'group', 'aria-label': 'Días' });
    for (let i = 0; i < DIAS_VISIBLES; i++) {
      const ymd = sumarDias(hoy, i);
      const cerrado = !abierto(ymd);
      tira.append(
        el(
          'button',
          {
            type: 'button', class: 'ag-dia', 'aria-pressed': String(ymd === r.dia),
            'aria-label': `${fechaLarga(ymd)}${cerrado ? ', cerrado' : ''}`, disabled: cerrado,
            onclick: () => { r.aviso = null; elegirDia(ymd); },
          },
          el('span', { class: 'ag-dia__sem' }, i === 0 ? 'Hoy' : diaCorto(ymd)),
          el('span', { class: 'ag-dia__num' }, diaNum(ymd)),
          el('span', { class: 'ag-dia__mes' }, mesCorto(ymd))
        )
      );
    }
    const mover = (dir) => tira.scrollBy({ left: dir * tira.clientWidth * 0.8, behavior: 'smooth' });
    cuerpo.append(
      el(
        'div',
        { class: 'ag-cal' },
        el(
          'div',
          { class: 'ag-cal__barra' },
          el('p', { class: 'ag-cal__mes' }, mesAnio(r.dia)),
          el(
            'div',
            { class: 'ag-cal__flechas' },
            el('button', { type: 'button', class: 'ag-flecha', 'aria-label': 'Días anteriores', onclick: () => mover(-1) }, icono(I.izq)),
            el('button', { type: 'button', class: 'ag-flecha', 'aria-label': 'Días siguientes', onclick: () => mover(1) }, icono(I.der))
          )
        ),
        tira
      )
    );
    requestAnimationFrame(() => {
      const sel = tira.querySelector('[aria-pressed="true"]');
      if (sel) tira.scrollLeft = sel.offsetLeft - tira.clientWidth / 2 + sel.clientWidth / 2;
    });
    const zona = el('div', { class: 'ag-horas', 'aria-live': 'polite' });
    cuerpo.append(el('p', { class: 'ag-fecha-larga' }, icono(I.cal), fechaLarga(r.dia)), zona);
    if (r.slots === null) {
      zona.append(el('p', { class: 'ag-cargando' }, 'Buscando horarios libres…'));
      return;
    }
    if (r.error) {
      zona.append(
        el('div', { class: 'ag-vacio' }, el('p', {}, 'No pudimos cargar los horarios.'),
          el('button', { class: 'btn btn--sm', type: 'button', onclick: () => elegirDia(r.dia) }, 'Reintentar'))
      );
      return;
    }
    const vigentes = r.slots.filter((s) => new Date(s).getTime() > Date.now()); // si la ventana quedó abierta un rato
    if (!vigentes.length) {
      zona.append(
        el(
          'div',
          { class: 'ag-vacio' },
          el('p', {}, abierto(r.dia) ? 'No quedan horarios libres este día.' : 'Este día el salón está cerrado.'),
          el('button', { class: 'btn btn--sm btn--borde', type: 'button', onclick: () => elegirDia(sumarDias(r.dia, 1), true) }, 'Ver el siguiente día disponible')
        )
      );
      return;
    }
    for (const [nombre, cond] of [['Mañana', (h) => h < 12], ['Tarde', (h) => h >= 12 && h < 17], ['Noche', (h) => h >= 17]]) {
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
                type: 'button', class: 'ag-slot', 'aria-pressed': String(r.slot === s),
                onclick: (e) => {
                  r.slot = s;
                  r.aviso = null;
                  zona.querySelectorAll('.ag-slot').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
                  pintarPie();
                },
              },
              hora(s)
            )
          )
        )
      );
    }
  }

  seguir.addEventListener('click', async () => {
    if (!r.slot || r.guardando) return;
    r.guardando = true;
    seguir.textContent = 'Guardando…';
    pintarPie();
    try {
      r.hecho = await api.reagendarMiCita(c.code, st.nombre, st.telefono, r.slot);
      dialog.addEventListener('close', () => recargar(['ok', 'Tu cita quedó reagendada. Te confirmaremos el nuevo horario por WhatsApp.']));
    } catch (err) {
      r.aviso = err.message;
      if (err.codigo === 'horario_ocupado') return elegirDia(r.dia).finally(() => (r.guardando = false));
    } finally {
      r.guardando = false;
      seguir.textContent = 'Confirmar cambio';
    }
    pintar();
  });

  if (!st.abiertos) {
    try {
      st.abiertos = new Set(((await api.infoSalon()) || []).map((h) => Number(h.weekday)));
    } catch {
      st.abiertos = null;
    }
  }
  let primero = hoyYmd();
  for (let i = 0; i < 7 && !abierto(primero); i++) primero = sumarDias(primero, 1);
  elegirDia(primero, true);
  cuerpo.querySelector('.ag__titulo')?.focus();
}

// ---------- Inicio ----------
// Pinta Mis reservas dentro de un contenedor. Lo usan la página /ingresar y la ventana flotante de Ingresar.
export function montarMisReservas(nodo) {
  raiz = nodo;
  if (!configurado) {
    vaciar(raiz).append(
      el('p', { class: 'aviso aviso--info' }, 'La consulta en línea no está disponible en este momento. Escríbenos por WhatsApp con tu código de reserva.')
    );
    return;
  }
  vistaFormulario();
}

const enPagina = document.querySelector('[data-mr]');
if (enPagina) montarMisReservas(enPagina);
