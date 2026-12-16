// Contenido que la administración maneja desde el panel: promociones (inicio) y galería (/reservar#galeria).
// Si la base de datos no responde, la página se queda con lo que trae el HTML.
import { el } from './lib/dom.js';
import { rpcPublica, urlFoto, configurado } from './lib/publico.js';

const cfg = window.APP_CONFIG || {};
const SALON = { p_salon_slug: 'spazio' };

const hoyBogota = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const diaMes = (ymd) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'UTC' });

function vigencia(fin) {
  if (!fin) return null;
  return fin === hoyBogota() ? 'Termina hoy' : `Válida hasta el ${diaMes(fin)}`;
}

function botonPromo(p) {
  const wa = String(cfg.whatsapp || '').replace(/\D/g, '');
  if (p.cta === 'ninguno') return null;
  if (p.cta === 'servicios') return el('a', { class: 'btn btn--borde', href: '/servicios' }, 'Ver servicios');
  if (p.cta === 'whatsapp' && wa) {
    const texto = `Hola Spazio, quiero la promoción "${p.title}".`;
    return el('a', { class: 'btn', href: `https://wa.me/${wa}?text=${encodeURIComponent(texto)}`, target: '_blank', rel: 'noopener' }, 'Pedirla por WhatsApp');
  }
  // 'reservar' (y WhatsApp mientras no haya número configurado): abre la ventana de reservas.
  const href = p.service_id ? `/reservar?servicio=${encodeURIComponent(p.service_id)}` : '/reservar';
  return el('a', { class: 'btn', href }, p.service_id ? 'Reservar esta promoción' : 'Reservar cita');
}

function tarjetaPromo(p) {
  const src = urlFoto(p.image_path);
  const sello = p.highlight ? el('p', { class: `sello sello--promo${src ? '' : ' sello--solo'}` }, p.highlight) : null;
  return el(
    'article',
    { class: `promo${src ? ' promo--foto' : ''}` },
    src
      ? el('div', { class: 'promo__foto' }, el('img', { src, alt: '', width: '800', height: '800', loading: 'lazy', decoding: 'async' }), sello)
      : sello,
    el(
      'div',
      { class: 'promo__texto' },
      el('h2', { class: 'promo__titulo' }, p.title),
      p.body ? el('p', { class: 'promo__cuerpo' }, p.body) : null,
      p.ends_on ? el('p', { class: 'promo__vigencia' }, vigencia(p.ends_on)) : null,
      botonPromo(p)
    )
  );
}

async function promociones(seccion) {
  const lista = seccion.querySelector('[data-promos-lista]');
  const promos = await rpcPublica('public_promotions', SALON);
  if (!Array.isArray(promos) || !promos.length || !lista) return;
  lista.classList.toggle('promos__lista--varias', promos.length > 1);
  lista.replaceChildren(...promos.map(tarjetaPromo));
  seccion.hidden = false;
}

// Las fotos del panel van primero; mientras sean menos de 6, se completan con las del HTML.
async function galeria(nodo) {
  const fotos = await rpcPublica('public_gallery', SALON);
  if (!Array.isArray(fotos) || !fotos.length) return;
  const nuevas = fotos
    .map((f) => {
      const src = urlFoto(f.path);
      if (!src) return null;
      const img = el('img', { src, alt: f.alt, width: String(f.width), height: String(f.height), loading: 'lazy', decoding: 'async' });
      const fig = el('figure', {}, img, el('figcaption', {}, f.caption));
      img.addEventListener('error', () => fig.remove(), { once: true });
      return fig;
    })
    .filter(Boolean);
  const relleno = [...nodo.children].slice(0, Math.max(0, 6 - nuevas.length));
  nodo.replaceChildren(...nuevas, ...relleno);
}

if (configurado) {
  const seccionPromos = document.querySelector('[data-promos]');
  const nodoGaleria = document.querySelector('[data-galeria]');
  if (seccionPromos) promociones(seccionPromos).catch(() => {});
  if (nodoGaleria) galeria(nodoGaleria).catch(() => {});
}
