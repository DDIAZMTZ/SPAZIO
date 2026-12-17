// Piezas de interfaz del panel. Sin innerHTML: todo texto entra como texto.
import { el, vaciar, mostrarAviso } from '../lib/dom.js';
import { ESTADOS, telWa } from '../lib/format.js';

export { el, vaciar, mostrarAviso };

const SVG = 'http://www.w3.org/2000/svg';
export const I = {
  resumen: ['M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 4v4h6V4z'],
  agenda: ['M7 3v3M17 3v3M4 9h16', 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z'],
  reservas: ['M8 6h12M8 12h12M8 18h12', 'M4 6h.01M4 12h.01M4 18h.01'],
  clientes: ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M2 21c1-4 3.8-6 7-6s6 2 7 6', 'M16 3.5a4 4 0 0 1 0 7.5M18 15c2 .8 3.4 2.8 4 6'],
  servicios: ['M6 6a2.5 2.5 0 1 0 0 .1M6 18a2.5 2.5 0 1 0 0 .1', 'M8 7.5L20 17M8 16.5L20 7'],
  equipo: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5'],
  horarios: ['M12 7v5l3 2', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'],
  salir: ['M15 4h4v16h-4', 'M10 8l-4 4 4 4M6 12h10'],
  mas: 'M12 5v14M5 12h14',
  cerrar: 'M6 6l12 12M18 6L6 18',
  izq: 'M15 5l-7 7 7 7',
  der: 'M9 5l7 7-7 7',
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  buscar: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-4-4'],
  tel: 'M6.6 3h3l1.5 4.5-2 1.3a11 11 0 0 0 6.1 6.1l1.3-2L21 14.4v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4.6 5.2 2 2 0 0 1 6.6 3z',
  wa: ['M4 20l1.3-4A8 8 0 1 1 8 18.7z', 'M9 9.5c.3 2 2.5 4.2 4.5 4.5l1-1 2 1c-.3 1-1.2 1.6-2.2 1.5C11 15.2 8.8 13 8.5 9.7 8.4 8.7 9 7.8 10 7.5l1 2z'],
  editar: ['M4 20h4L19 9l-4-4L4 16z', 'M13 7l4 4'],
  borrar: ['M5 7h14M10 7V4h4v3', 'M7 7l1 13h8l1-13'],
  menu: 'M4 7h16M4 12h16M4 17h16',
  campana: ['M6 16V11a6 6 0 1 1 12 0v5l2 2H4z', 'M10 20a2 2 0 0 0 4 0'],
  reloj: ['M12 7v5l3 2', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'],
  casa: ['M4 11l8-7 8 7', 'M6 10v10h12V10'],
  nota: ['M6 3h9l4 4v14H6z', 'M9 12h7M9 16h5'],
  refrescar: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
  usuarios: ['M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z', 'M9 12l2 2 4-4'],
  reportes: ['M4 20V10M10 20V4M16 20v-7M22 20H2'],
  auditoria: ['M6 3h9l4 4v14H6z', 'M9 11h7M9 15h7M9 7h3'],
  ingresos: ['M3 7h18v10H3z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M6.5 10v4M17.5 10v4'],
  galeria: ['M4 5h16v14H4z', 'M4 16l4.5-4.5 3.5 3.5 2.5-2.5L20 18', 'M15.5 8.5h.01'],
  logo: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7.5l1.3 2.9 3.2.3-2.4 2.1.7 3.1L12 14.3 9.2 15.9l.7-3.1-2.4-2.1 3.2-.3z'],
  promociones: ['M3 12V4h8l9.5 9.5-8 8z', 'M7.5 8h.01'],
  llave: ['M14 10a4 4 0 1 0-1.2 2.8L20 20M17 17l2-2M15 15l2-2'],
  descargar: ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 19.5h14'],
};

export function icono(d, clase = 'ico') {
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

export const badge = (estado) => el('span', { class: `badge badge--${estado}` }, ESTADOS[estado] || estado);

export function boton(texto, { clase = 'btn btn--sm', ico, onclick, titulo, tipo = 'button', disabled } = {}) {
  return el('button', { type: tipo, class: clase, onclick, title: titulo, 'aria-label': titulo && !texto ? titulo : undefined, disabled }, ico ? icono(ico) : null, texto);
}

// Enlace de WhatsApp al cliente con mensaje listo
export function enlaceWaCliente(tel, mensaje) {
  const n = telWa(tel);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(mensaje)}` : null;
}

// ---- Avisos emergentes ----
let pila = null;
export function toast(texto, tipo = 'ok', { accion, alHacer, duracion = 4500 } = {}) {
  if (!pila) {
    pila = el('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(pila);
  }
  const t = el(
    'div',
    { class: `toast toast--${tipo}` },
    el('span', {}, texto),
    accion ? el('button', { type: 'button', class: 'toast__accion', onclick: () => (alHacer?.(), t.remove()) }, accion) : null
  );
  pila.append(t);
  window.setTimeout(() => t.classList.add('is-saliendo'), duracion);
  window.setTimeout(() => t.remove(), duracion + 400);
}

// ---- Ventanas (dialog nativo) ----
export function ventana({ titulo, subtitulo, contenido, acciones = [], ancho = 'md', alCerrar }) {
  const cuerpo = el('div', { class: 'vent__cuerpo' });
  const pie = el('footer', { class: 'vent__pie' });
  const d = el(
    'dialog',
    { class: `vent vent--${ancho}`, 'aria-labelledby': 'vent-titulo' },
    el(
      'header',
      { class: 'vent__cabeza' },
      el('div', {}, el('h2', { id: 'vent-titulo' }, titulo), subtitulo ? el('p', {}, subtitulo) : null),
      el('button', { type: 'button', class: 'vent__cerrar', 'aria-label': 'Cerrar', onclick: () => d.close() }, icono(I.cerrar))
    ),
    cuerpo,
    pie
  );
  const poner = (nodos) => vaciar(cuerpo).append(...[].concat(nodos).filter(Boolean));
  const ponerAcciones = (lista) => vaciar(pie).append(...lista.filter(Boolean));
  poner(contenido);
  ponerAcciones(acciones);
  pie.hidden = acciones.length === 0;
  d.addEventListener('close', () => {
    d.remove();
    alCerrar?.();
  });
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  });
  document.body.append(d);
  d.showModal();
  return {
    dialog: d,
    cuerpo,
    poner,
    acciones: (lista) => {
      ponerAcciones(lista);
      pie.hidden = lista.length === 0;
    },
    cerrar: () => d.close(),
  };
}

export function confirmar({ titulo, texto, si = 'Sí, continuar', no = 'Volver', peligro = false }) {
  return new Promise((resolve) => {
    let respuesta = false;
    const v = ventana({
      titulo,
      ancho: 'sm',
      contenido: el('p', { class: 'vent__texto' }, texto),
      acciones: [
        boton(no, { clase: 'btn btn--borde', onclick: () => v.cerrar() }),
        boton(si, {
          clase: `btn${peligro ? ' btn--peligro' : ''}`,
          onclick: () => {
            respuesta = true;
            v.cerrar();
          },
        }),
      ],
      alCerrar: () => resolve(respuesta),
    });
  });
}

// Estado de un botón mientras trabaja
export async function trabajando(btn, fn) {
  const texto = btn.textContent;
  btn.disabled = true;
  btn.classList.add('is-cargando');
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.classList.remove('is-cargando');
    if (btn.isConnected && !btn.textContent) btn.textContent = texto;
  }
}

export function vacio(texto, extra) {
  return el('div', { class: 'vacio' }, el('p', {}, texto), extra || null);
}

export function cargando(texto = 'Cargando…') {
  return el('div', { class: 'cargando', role: 'status' }, el('span', { class: 'giro', 'aria-hidden': 'true' }), texto);
}

// Campo de formulario sencillo
export function campo(etiqueta, input, ayuda) {
  const id = input.id || `c-${Math.random().toString(36).slice(2, 8)}`;
  input.id = id;
  return el('div', { class: 'campo' }, el('label', { for: id }, etiqueta), input, ayuda ? el('span', { class: 'ayuda' }, ayuda) : null);
}

// Rango de Postgres '["2026-12-20 13:00:00+00","2026-12-20 14:00:00+00")' → { desde, hasta } ISO
export function parseRango(r) {
  const m = /^[[(]"?([^",]*)"?,"?([^",)\]]*)"?[)\]]$/.exec(String(r || '').trim());
  if (!m) return null;
  const a = (s) => (s ? new Date(s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString() : null);
  return { desde: a(m[1]), hasta: a(m[2]) };
}
