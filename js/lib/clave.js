// Campo de contraseña con un secador para verla: al tocarlo, el aire "sopla" los puntos
// (del lado del secador hacia el inicio) y van apareciendo las letras.
// Sin JavaScript inline ni estilos en atributos: la CSP lo prohíbe; el retraso de cada letra va por CSSOM.
import { el } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';

function svg(tag, attrs) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

// Secador de perfil con la boquilla hacia la izquierda (hacia el texto).
function icono() {
  const s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', class: 'clave-secador__ico' });
  s.append(
    svg('path', { d: 'M8 5h7.5a4 4 0 0 1 0 8H8z' }), // cuerpo
    svg('path', { d: 'M8 6.3H5.2a1 1 0 0 0-1 1v3.4a1 1 0 0 0 1 1H8' }), // boquilla
    svg('circle', { cx: '15.5', cy: '9', r: '1.6' }), // rejilla
    svg('path', { d: 'M12.6 13l-.9 6.6a1.2 1.2 0 0 0 1.2 1.4h1.3a1.2 1.2 0 0 0 1.2-1.1l.7-6.9' }), // mango
    svg('path', { class: 'clave-secador__soplo', d: 'M2.5 7.6H.8M2.5 10.4H.8M3 9H.3' }) // aire (solo cuando se ve)
  );
  return s;
}

// Ráfagas que salen de la boquilla (derecha, y = 24) y se abren en abanico hacia el texto.
// [trazo, grosor, duración en s, retraso en s]
const RAFAGAS = [
  ['M300 24C262 23 236 13 196 15S118 5 0 9', 1.6, 0.62, 0],
  ['M300 24C250 24 214 31 168 25S70 19 0 25', 2.6, 0.5, 0.18],
  ['M300 25C258 28 228 41 180 37S86 44 0 40', 1.6, 0.68, 0.32],
  ['M300 23C268 22 240 17 206 20S136 28 52 19', 2.1, 0.55, 0.42],
  ['M300 25C262 27 236 33 198 30S122 30 36 33', 1.9, 0.6, 0.08],
  ['M300 24C270 21 246 9 214 9S150 2 82 4', 1.3, 0.74, 0.52],
  ['M300 24C256 25 222 20 176 21S94 13 0 17', 2.3, 0.46, 0.26],
  ['M300 24C264 26 238 36 202 35S140 42 60 44', 1.3, 0.7, 0.6],
]
// Aire caliente de fondo: dos trazos anchos y muy suaves que dan volumen al chorro
const CORRIENTE = ['M300 24C240 22 190 14 120 16S40 14 0 14', 'M300 24C240 26 190 34 120 32S40 34 0 34'];
let cuenta = 0;
const azar = (a, b) => a + Math.random() * (b - a);

function rafagas() {
  const id = `clave-aire-${++cuenta}`;
  const s = svg('svg', { viewBox: '0 0 300 48', preserveAspectRatio: 'none', class: 'clave-secador__rafagas', 'aria-hidden': 'true', focusable: 'false' });
  const grad = svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: '300', y1: '0', x2: '0', y2: '0' });
  grad.append(
    svg('stop', { offset: '0', 'stop-color': '#e2b48c', 'stop-opacity': '1' }),
    svg('stop', { offset: '0.45', 'stop-color': '#c9a27e', 'stop-opacity': '0.7' }),
    svg('stop', { offset: '1', 'stop-color': '#ebd9cf', 'stop-opacity': '0' })
  );
  const defs = svg('defs', {});
  defs.append(grad);
  s.append(defs);
  for (const d of CORRIENTE) s.append(svg('path', { d, class: 'clave-secador__corriente', stroke: `url(#${id})`, 'vector-effect': 'non-scaling-stroke' }));
  RAFAGAS.forEach(([d, ancho, t, r], i) => {
    const g = svg('g', { class: `clave-secador__ola clave-secador__ola--${i % 3}` });
    const p = svg('path', { d, pathLength: '300', class: 'clave-secador__rafaga', stroke: `url(#${id})`, 'stroke-width': String(ancho), 'vector-effect': 'non-scaling-stroke' });
    p.style.setProperty('--t', `${t}s`);
    p.style.setProperty('--r', `${r}s`);
    g.append(p);
    s.append(g);
  });
  return s;
}

// Motas de polvo y gotitas que arrastra el viento
function motas() {
  return Array.from({ length: 9 }, () => {
    const m = el('span', { class: 'clave-secador__mota' });
    m.style.setProperty('--dy', `${azar(-16, 16).toFixed(1)}px`);
    m.style.setProperty('--t', `${azar(0.45, 0.85).toFixed(2)}s`);
    m.style.setProperty('--r', `${azar(0, 0.6).toFixed(2)}s`);
    m.style.setProperty('--z', azar(0.6, 1.3).toFixed(2));
    return m;
  });
}

const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function conSecador(input) {
  const vista = el('div', { class: 'clave-secador__vista', 'aria-hidden': 'true' });
  const aire = el('div', { class: 'clave-secador__aire', 'aria-hidden': 'true' }, el('span', { class: 'clave-secador__calor' }), rafagas(), ...motas());
  const btn = el('button', { type: 'button', class: 'clave-secador__btn', 'aria-pressed': 'false', 'aria-label': 'Mostrar contraseña', title: 'Mostrar contraseña' }, icono());
  if (input.id) btn.setAttribute('aria-controls', input.id);
  input.classList.add('clave-secador__input');
  const nodo = el('div', { class: 'clave-secador' }, input, vista, aire, btn);
  let reloj = 0;
  let apagado = 0;

  const estado = (visible) => {
    btn.setAttribute('aria-pressed', String(visible));
    const t = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
    btn.setAttribute('aria-label', t);
    btn.title = t;
  };

  // Al terminar, el aire se desvanece en vez de cortarse de golpe
  const terminar = ({ suave = true } = {}) => {
    clearTimeout(reloj);
    reloj = 0;
    if (suave && nodo.classList.contains('is-soplando')) {
      nodo.classList.add('is-apagando');
      clearTimeout(apagado);
      apagado = setTimeout(() => nodo.classList.remove('is-apagando'), 320);
    }
    nodo.classList.remove('is-soplando');
    vista.replaceChildren();
    input.type = 'text';
  };

  function mostrar({ animar = true } = {}) {
    clearTimeout(reloj);
    estado(true);
    const letras = Array.from(input.value);
    if (!animar || !letras.length || sinMovimiento()) return terminar({ suave: false });

    // La capa copia la posición del texto del campo para que cada letra salga donde estaba su punto.
    const cs = getComputedStyle(input);
    vista.style.paddingLeft = `${parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth)}px`;
    for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'color']) vista.style[p] = cs[p];
    const paso = Math.min(55, 650 / letras.length);
    const n = letras.length;
    vista.replaceChildren(
      ...letras.map((c, i) => {
        const s = el('span', { class: 'clave-secador__c' }, el('span', { class: 'clave-secador__l' }, c));
        // El aire llega primero a las letras cercanas al secador (las del final).
        s.style.setProperty('--d', `${Math.round(220 + (n - 1 - i) * paso)}ms`);
        // Cada punto sale volando por su lado, como lo empuja el viento
        s.style.setProperty('--px', `${azar(-38, -18).toFixed(1)}px`);
        s.style.setProperty('--py', `${azar(-14, 10).toFixed(1)}px`);
        s.style.setProperty('--pr', `${azar(-260, -60).toFixed(0)}deg`);
        return s;
      })
    );
    nodo.classList.add('is-soplando');
    reloj = setTimeout(terminar, 220 + (n - 1) * paso + 560);
  }

  function ocultar() {
    clearTimeout(reloj);
    clearTimeout(apagado);
    reloj = 0;
    nodo.classList.remove('is-soplando', 'is-apagando');
    vista.replaceChildren();
    input.type = 'password';
    estado(false);
  }

  btn.addEventListener('click', () => {
    if (btn.getAttribute('aria-pressed') === 'true') ocultar();
    else mostrar();
  });
  // Si la persona escribe mientras sopla, se muestra de una vez lo que hay.
  input.addEventListener('input', () => {
    if (reloj) terminar();
  });

  return { nodo, mostrar, ocultar };
}
