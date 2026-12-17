// Presentación al abrir la web: el logo aparece en el centro de la pantalla y luego vuela a su lugar
// en el encabezado.
// * Logo de siempre (navideño): el logo aparece sin gorro y el gorro le cae desde arriba.
// * Logo cambiado desde el panel: entrada distinta (aro dorado que se dibuja, el logo se abre y un destello).
// js/marca-temprana.js decide si se muestra (una vez por visita, sin "reducir movimiento") y pone html.intro.
// Todo con Web Animations: sin estilos en atributos, como pide la CSP.
import { logoSrc, LOGO_DEFECTO } from './lib/marca.js';

const H = document.documentElement;
const SIN_GORRO = '/img/intro/logo-sin-gorro.webp';
const GORRO = '/img/intro/gorro.webp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const azar = (a, b) => a + Math.random() * (b - a);

function nodo(tag, clase, attrs = {}) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

// Espera a que la imagen esté lista para pintarse (o se rinde a tiempo)
function lista(img, ms = 1500) {
  return Promise.race([img.decode().then(() => true, () => false), espera(ms).then(() => false)]);
}

const suave = () => H.classList.contains('intro-suave');

function terminar(capa) {
  H.classList.remove('intro', 'intro-lista', 'intro-suave');
  capa?.remove();
}

// Chispas que saltan cuando el gorro cae sobre el logo
function chispas(logo, x, y) {
  for (let i = 0; i < 12; i++) {
    const c = nodo('span', `intro__chispa${i % 3 === 0 ? ' intro__chispa--oro' : ''}`);
    logo.append(c);
    const ang = azar(Math.PI * 0.95, Math.PI * 2.05); // hacia los lados y arriba
    const dist = azar(18, 46);
    const tam = azar(0.6, 1.3);
    c.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${tam})`, opacity: 1 },
        { transform: `translate(${x + Math.cos(ang) * dist}px, ${y + Math.sin(ang) * dist}px) scale(${tam * 0.3})`, opacity: 0 },
      ],
      { duration: azar(450, 750), easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'forwards' }
    );
  }
}

async function entradaGorro(logo, gorro) {
  if (suave()) {
    // Movimiento reducido: el logo aparece con un fundido y el gorro baja apenas, también con fundido
    await logo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-out', fill: 'both' }).finished;
    gorro.classList.add('is-cayendo');
    await gorro.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: 'ease-out', fill: 'both' }).finished;
    return;
  }
  await logo.animate(
    [
      { opacity: 0, transform: 'scale(.72)', filter: 'blur(8px)' },
      { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' },
    ],
    { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }
  ).finished;

  // El gorro cae desde arriba de la pantalla, gira en el aire, rebota y se acomoda.
  const r = gorro.getBoundingClientRect();
  const alto = r.bottom + 30;
  const duracion = 1050;
  const impacto = 0.6;
  const caida = gorro.animate(
    [
      { transform: `translate(-18px, ${-alto}px) rotate(-42deg)`, easing: 'cubic-bezier(.5,0,.9,.55)' },
      { transform: 'translate(0, 0) rotate(9deg)', offset: impacto, easing: 'cubic-bezier(.2,.7,.4,1)' },
      { transform: 'translate(1px, -10%) rotate(-6deg)', offset: 0.75, easing: 'cubic-bezier(.5,0,.7,.4)' },
      { transform: 'translate(0, 0) rotate(3deg)', offset: 0.88, easing: 'ease-out' },
      { transform: 'translate(0, 0) rotate(0deg)', offset: 1 },
    ],
    { duration: duracion, fill: 'both' }
  );
  gorro.classList.add('is-cayendo');
  await espera(duracion * impacto);
  // Al caer: el logo se aplasta un poquito y saltan chispas
  logo.animate(
    [
      { transform: 'scale(1)' },
      { transform: 'scale(1.045, .955)', offset: 0.3 },
      { transform: 'scale(.985, 1.02)', offset: 0.65 },
      { transform: 'scale(1)' },
    ],
    { duration: 420, easing: 'ease-out' }
  );
  const l = logo.getBoundingClientRect();
  const g = gorro.getBoundingClientRect();
  chispas(logo, g.left + g.width * 0.55 - l.left, g.bottom - g.height * 0.25 - l.top);
  await caida.finished;
}

async function entradaPropia(logo) {
  const aro = logo.querySelector('.intro__aro circle');
  const brillo = logo.querySelector('.intro__brillo i');
  const img = logo.querySelector('.intro__img');
  logo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'both' });
  // 1. Un aro dorado se dibuja alrededor
  await aro.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 560, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'both' }).finished;
  // 2. El logo se abre desde el centro, girando un poco
  logo.classList.add('is-abierto');
  await img.animate(
    [
      { clipPath: 'circle(0% at 50% 50%)', transform: 'scale(.82) rotate(-14deg)' },
      { clipPath: 'circle(72% at 50% 50%)', transform: 'scale(1) rotate(0deg)' },
    ],
    { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }
  ).finished;
  // 3. Destello que cruza el logo y una onda que se expande
  logo.querySelector('.intro__onda').animate(
    [
      { transform: 'scale(1)', opacity: 0.55 },
      { transform: 'scale(1.55)', opacity: 0 },
    ],
    { duration: 700, easing: 'ease-out', fill: 'forwards' }
  );
  await brillo.animate([{ transform: 'translateX(-130%) rotate(20deg)' }, { transform: 'translateX(130%) rotate(20deg)' }], {
    duration: 560,
    easing: 'cubic-bezier(.4,0,.2,1)',
    fill: 'forwards',
  }).finished;
}

// El logo vuela y se encoge hasta el del encabezado; la cortina se desvanece a la vez.
async function aSuLugar(capa, logo, destino) {
  const a = logo.getBoundingClientRect();
  const b = destino.getBoundingClientRect();
  const fondo = capa.querySelector('.intro__fondo');
  const visible = !suave() && b.width > 0 && b.bottom > 0 && b.top < innerHeight;
  fondo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 620, delay: 160, easing: 'ease-in-out', fill: 'forwards' });
  if (!visible) {
    await logo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, delay: 150, easing: 'ease-in-out', fill: 'forwards' }).finished;
    return;
  }
  const s = b.width / a.width;
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  // Un pequeño arco: primero se eleva un poco y luego baja a su sitio
  await logo.animate(
    [
      { transform: 'translate(0, 0) scale(1)' },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.55 - 18}px) scale(${1 - (1 - s) * 0.55})`, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
    ],
    { duration: 820, easing: 'cubic-bezier(.6,0,.25,1)', fill: 'forwards' }
  ).finished;
}

export async function iniciarIntro(marcaLista) {
  if (!H.classList.contains('intro')) return;
  const destino = document.querySelector('.header .marca__emblema');
  if (!destino || typeof document.body.animate !== 'function') return terminar();

  // Si el salón cambió el logo, se sabe al sincronizar (rápido; si tarda, se sigue con lo guardado)
  await Promise.race([marcaLista, espera(900)]).catch(() => {});
  const propio = logoSrc() !== LOGO_DEFECTO;

  const capa = nodo('div', `intro${propio ? ' intro--propio' : ''}`, { 'aria-hidden': 'true' });
  const logo = nodo('div', 'intro__logo');
  capa.append(nodo('div', 'intro__fondo'), logo);
  let gorro = null;
  const imgs = [];
  if (propio) {
    const img = nodo('img', 'intro__img', { src: logoSrc(), alt: '', decoding: 'async' });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'intro__aro');
    svg.setAttribute('viewBox', '0 0 100 100');
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 48.5, pathLength: 1 })) c.setAttribute(k, String(v));
    svg.append(c);
    const brillo = nodo('span', 'intro__brillo');
    brillo.append(nodo('i'));
    logo.append(nodo('span', 'intro__onda'), img, svg, brillo);
    imgs.push(img);
  } else {
    const base = nodo('img', 'intro__img', { src: SIN_GORRO, alt: '', decoding: 'async' });
    gorro = nodo('img', 'intro__gorro', { src: GORRO, alt: '', decoding: 'async' });
    logo.append(base, gorro);
    imgs.push(base, gorro);
  }
  document.body.append(capa);
  H.classList.add('intro-lista');

  // Tocar la pantalla o una tecla la salta
  let saltada = false;
  const saltar = () => {
    if (saltada) return;
    saltada = true;
    capa.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    capa.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).finished.then(() => terminar(capa));
  };
  capa.addEventListener('pointerdown', saltar);
  window.addEventListener('keydown', saltar, { once: true });

  try {
    const ok = (await Promise.all(imgs.map((i) => lista(i)))).every(Boolean);
    if (!ok) throw new Error('imagen');
    if (propio) await entradaPropia(logo);
    else await entradaGorro(logo, gorro);
    if (saltada) return;
    await espera(suave() ? 650 : propio ? 150 : 280);
    if (saltada) return;
    await aSuLugar(capa, logo, destino);
  } catch (e) {
    if (saltada) return;
    if (e?.name === 'AbortError') return; // animación cancelada al saltar
    await capa.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).finished.catch(() => {});
  }
  window.removeEventListener('keydown', saltar);
  if (!saltada) terminar(capa);
}
