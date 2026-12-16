// Comportamiento común de las páginas públicas. Sin innerHTML: solo atributos y texto.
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

// Botón Reservar fijo en el celular: aparece al pasar la portada
const fijo = document.querySelector('.reservar-fijo');
if (fijo) {
  document.body.classList.add('con-reservar-fijo');
  const portada = document.querySelector('.hero, .page-hero');
  if (portada && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      fijo.classList.toggle('is-visible', !entry.isIntersecting);
    }).observe(portada);
  } else {
    fijo.classList.add('is-visible');
  }
}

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
