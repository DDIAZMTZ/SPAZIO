// Logo del salón: la administración lo cambia desde el panel (sección Logo) y aquí se aplica en
// encabezado, pie, ventanas de reserva, panel e ícono de la pestaña.
// La ruta se guarda en el navegador para que en la siguiente visita el logo nuevo salga de una vez;
// js/marca-temprana.js oculta el logo de siempre mientras tanto, para que no se vea un cambio brusco.
import { rpcPublica, configurado } from './publico.js';

const cfg = window.APP_CONFIG || {};
export const LOGO_DEFECTO = '/img/logo-spazio.webp';
const CLAVE = 'spazio.logo';
const RUTA = /^marca\/[0-9a-f-]{36}\.(webp|png)$/;

export function urlLogo(ruta) {
  if (!RUTA.test(String(ruta || ''))) return null;
  return `${cfg.supabaseUrl}/storage/v1/object/public/web/${ruta}`;
}

function rutaGuardada() {
  try {
    const r = localStorage.getItem(CLAVE);
    return RUTA.test(r || '') ? r : null;
  } catch {
    return null;
  }
}

function guardar(ruta) {
  try {
    if (ruta) localStorage.setItem(CLAVE, ruta);
    else localStorage.removeItem(CLAVE);
  } catch {
    /* modo privado: se pide en cada visita */
  }
}

// Dirección del logo que deben usar las imágenes que se crean después (ventanas, panel).
export const logoSrc = () => urlLogo(rutaGuardada()) || LOGO_DEFECTO;

// Cambia todas las imágenes del logo de la página y el ícono de la pestaña.
export function aplicarLogo(ruta = rutaGuardada()) {
  const src = urlLogo(ruta) || LOGO_DEFECTO;
  document.querySelectorAll(`img[data-logo], img[src="${LOGO_DEFECTO}"]`).forEach((img) => {
    img.dataset.logo = '';
    if (img.getAttribute('src') !== src) img.src = src;
  });
  const icono = urlLogo(ruta) || '/favicon.png';
  document.querySelectorAll('link[rel="icon"]').forEach((l) => {
    if (l.getAttribute('href') !== icono) {
      l.href = icono;
      l.type = ruta?.endsWith('.png') || !ruta ? 'image/png' : 'image/webp';
    }
  });
  const touch = document.querySelector('link[rel="apple-touch-icon"]');
  if (touch) touch.href = urlLogo(ruta) || '/img/apple-touch-icon.png';
  document.documentElement.classList.remove('logo-propio');
}

// Pide a la base el logo vigente; si cambió, lo guarda y lo aplica.
export async function sincronizarLogo() {
  aplicarLogo();
  if (!configurado) return;
  try {
    const [fila] = await rpcPublica('public_marca', { p_salon_slug: 'spazio' });
    const ruta = RUTA.test(fila?.logo_path || '') ? fila.logo_path : null;
    if (ruta !== rutaGuardada()) {
      guardar(ruta);
      aplicarLogo(ruta);
    }
  } catch {
    /* sin conexión: se queda el que había */
  }
}

// El panel llama esto apenas cambia el logo, para verlo de inmediato sin recargar.
export function recordarLogo(ruta) {
  guardar(ruta);
  aplicarLogo(ruta);
}
