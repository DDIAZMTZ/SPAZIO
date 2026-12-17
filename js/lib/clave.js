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

const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function conSecador(input) {
  const vista = el('div', { class: 'clave-secador__vista', 'aria-hidden': 'true' });
  const aire = el('div', { class: 'clave-secador__aire', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i'));
  const btn = el('button', { type: 'button', class: 'clave-secador__btn', 'aria-pressed': 'false', 'aria-label': 'Mostrar contraseña', title: 'Mostrar contraseña' }, icono());
  if (input.id) btn.setAttribute('aria-controls', input.id);
  input.classList.add('clave-secador__input');
  const nodo = el('div', { class: 'clave-secador' }, input, vista, aire, btn);
  let reloj = 0;

  const estado = (visible) => {
    btn.setAttribute('aria-pressed', String(visible));
    const t = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
    btn.setAttribute('aria-label', t);
    btn.title = t;
  };

  const terminar = () => {
    clearTimeout(reloj);
    reloj = 0;
    nodo.classList.remove('is-soplando');
    vista.replaceChildren();
    input.type = 'text';
  };

  function mostrar({ animar = true } = {}) {
    clearTimeout(reloj);
    estado(true);
    const letras = Array.from(input.value);
    if (!animar || !letras.length || sinMovimiento()) return terminar();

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
        return s;
      })
    );
    nodo.classList.add('is-soplando');
    reloj = setTimeout(terminar, 220 + (n - 1) * paso + 560);
  }

  function ocultar() {
    clearTimeout(reloj);
    reloj = 0;
    nodo.classList.remove('is-soplando');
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
