// Comportamiento común de las páginas públicas. Sin innerHTML: solo atributos y texto.
import { sincronizarLogo } from './lib/marca.js';
import { iniciarIntro } from './intro.js';

iniciarIntro(sincronizarLogo());
const cfg = window.APP_CONFIG || {};
document.documentElement.classList.add('js');

// Encabezado con borde al hacer scroll
const header = document.querySelector('.header');
const onScroll = () => header?.classList.toggle('is-scrolled', window.scrollY > 8);
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });

// Menú del celular
const menuBtn = document.querySelector('.menu-btn');
const nav = document.getElementById('nav');
if (menuBtn && nav) {
  const cerrar = () => {
    nav.classList.remove('is-open');
    menuBtn.setAttribute('aria-expanded', 'false');
  };
  menuBtn.addEventListener('click', () => {
    const abierto = nav.classList.toggle('is-open');
    menuBtn.setAttribute('aria-expanded', String(abierto));
  });
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) cerrar();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cerrar();
  });
}

// ---------- Un solo botón de reservar a la vista ----------
// La página tiene varios botones de reservar, pero al hacer scroll se ve uno solo a la vez:
// - si hay uno en el contenido, se ocultan el del encabezado y el fijo del celular;
// - si aparecen dos en el contenido, se queda el primero hasta que salga de la pantalla;
// - si no hay ninguno, aparece el del encabezado (computador) o el fijo de abajo (celular).
const fijo = document.querySelector('.reservar-fijo');
if (fijo) document.body.classList.add('con-reservar-fijo');
const btnEncabezado = document.querySelector('.header__acciones > a.btn');
const enMovil = window.matchMedia('(max-width: 720px)');
// Solo enlaces escritos a /reservar (con o sin ?servicio=…), nunca anclas como "#" o "/reservar#galeria".
const esReserva = (a) => /^\/reservar(\?[^#]*)?$/.test(a.getAttribute('href') || '');
let ctaActual = null;
function unSoloBoton() {
  const arriba = header ? header.getBoundingClientRect().bottom : 0;
  const enPantalla = (n) => {
    const r = n.getBoundingClientRect();
    const medio = r.top + r.height / 2;
    return r.width > 0 && medio > arriba && medio < window.innerHeight;
  };
  const delContenido = [...document.querySelectorAll('a.btn')].filter(
    (a) => a !== fijo && a !== btnEncabezado && !a.closest('.header, dialog') && esReserva(a)
  );
  const visibles = delContenido.filter(enPantalla);
  if (!visibles.includes(ctaActual)) ctaActual = visibles[0] || null;
  delContenido.forEach((a) => a.classList.toggle('cta-oculta', a !== ctaActual));
  const usaFijo = Boolean(fijo && enMovil.matches);
  if (fijo) fijo.classList.toggle('is-visible', usaFijo && !ctaActual);
  btnEncabezado?.classList.toggle('cta-oculta', Boolean(ctaActual) || usaFijo);
}
let ctaPendiente = false;
const programarCta = () => {
  if (ctaPendiente) return;
  ctaPendiente = true;
  requestAnimationFrame(() => {
    ctaPendiente = false;
    unSoloBoton();
  });
};
unSoloBoton();
window.addEventListener('scroll', programarCta, { passive: true });
window.addEventListener('resize', programarCta);
window.addEventListener('load', programarCta);
// Contenido que llega después (promociones, catálogo de servicios)
const principal = document.querySelector('main');
if (principal && 'MutationObserver' in window) new MutationObserver(programarCta).observe(principal, { childList: true, subtree: true });

// Enlaces de WhatsApp e Instagram desde la configuración
const waNumero = String(cfg.whatsapp || '').replace(/\D/g, '');
document.querySelectorAll('[data-wa]').forEach((a) => {
  if (!waNumero) {
    a.hidden = true;
    return;
  }
  const texto = a.getAttribute('data-wa') || 'Hola Spazio, quiero agendar una cita.';
  a.href = `https://wa.me/${waNumero}?text=${encodeURIComponent(texto)}`;
  a.target = '_blank';
  a.rel = 'noopener';
});
document.querySelectorAll('[data-ig]').forEach((a) => {
  a.href = cfg.instagram;
  a.target = '_blank';
  a.rel = 'noopener';
});
document.querySelectorAll('[data-maps]').forEach((a) => {
  a.href = cfg.mapsUrl;
  a.target = '_blank';
  a.rel = 'noopener';
});

// Reservar: todo enlace a /reservar (sin #ancla) abre la ventana flotante de agenda.
// Ingresar: todo enlace a /ingresar abre la ventana flotante de ingreso.
// Sin JavaScript, el enlace sigue llevando a la página /reservar.
const abrirIngreso = async (opciones) => {
  const { abrirIngreso: abrir } = await import('./ingreso.js');
  abrir(opciones);
};
const abrirAgenda = async (opciones) => {
  const { abrirAgendar } = await import('./agendar.js');
  abrirAgendar(opciones);
};
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  if (!a) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  // Ingresar: ventana flotante para elegir cómo entrar (Mis reservas o rol del equipo)
  if (url.pathname === '/ingresar') {
    e.preventDefault();
    nav?.classList.remove('is-open');
    abrirIngreso({ vista: url.hash === '#mis-reservas' ? 'cliente' : 'inicio' });
    return;
  }
  if (url.pathname !== '/reservar' || url.hash) return;
  e.preventDefault();
  nav?.classList.remove('is-open');
  abrirAgenda({
    categoria: url.searchParams.get('categoria') || undefined,
    servicio: url.searchParams.get('servicio') || undefined,
  });
});
// Si se llega a /reservar?categoria=… o ?agendar, se abre de una vez.
if (location.pathname === '/reservar') {
  const q = new URLSearchParams(location.search);
  if (q.has('categoria') || q.has('servicio') || q.has('agendar')) {
    abrirAgenda({ categoria: q.get('categoria') || undefined, servicio: q.get('servicio') || undefined });
  }
}

// Promociones y galería que se administran desde el panel
if (document.querySelector('[data-promos], [data-galeria]')) import('./contenido.js');

// Año del pie de página
document.querySelectorAll('[data-year]').forEach((el) => {
  el.textContent = String(new Date().getFullYear());
});

// Vitrina "Lo que hacemos": cambia la foto grande al elegir un servicio
const vitrinaImg = document.querySelector('[data-vitrina-img]');
const vitrinaBtns = document.querySelectorAll('.vitrina__item');
vitrinaBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    vitrinaBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    if (!vitrinaImg) return;
    vitrinaImg.style.opacity = '0';
    const src = btn.getAttribute('data-img');
    const alt = btn.getAttribute('data-alt') || '';
    window.setTimeout(() => {
      vitrinaImg.src = src;
      vitrinaImg.alt = alt;
      vitrinaImg.style.opacity = '1';
    }, 180);
  });
});
