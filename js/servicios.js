// /servicios: si el sistema está activo, el catálogo se lee de la base de datos (solo columnas públicas).
// Si no, queda el catálogo escrito en el HTML.
import { configurado } from './lib/supabase.js';
import { el, vaciar } from './lib/dom.js';
import { precio, duracion } from './lib/format.js';

const SVG = 'http://www.w3.org/2000/svg';
function flecha() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', 'M5 12h14M13 6l6 6-6 6');
  svg.append(p);
  return el('span', { class: 'servicio__ir', 'aria-hidden': 'true' }, svg);
}

async function cargar() {
  if (!configurado) return;
  const { catalogo } = await import('./api/citas.js');
  let servicios;
  try {
    servicios = await catalogo();
  } catch {
    return; // se conserva el catálogo estático
  }
  if (!Array.isArray(servicios) || servicios.length === 0) return;

  document.querySelectorAll('.servicios-lista[data-categoria]').forEach((lista) => {
    const cat = lista.getAttribute('data-categoria');
    const deCat = servicios.filter((s) => s.category_slug === cat);
    if (deCat.length === 0) return;
    vaciar(lista).append(
      ...deCat.map((s) =>
        el(
          'li',
          { class: 'servicio' },
          // Toda la tarjeta abre la reserva con el servicio elegido (sin un botón por servicio).
          el(
            'a',
            { class: 'servicio__enlace', href: `/reservar?servicio=${encodeURIComponent(s.id)}`, 'aria-label': `Reservar ${s.name}` },
            el('h3', {}, s.name),
            s.description ? el('p', {}, s.description) : null,
            el('div', { class: 'servicio__meta' }, el('span', {}, duracion(s.duration_min)), el('span', { class: 'precio' }, precio(s.price_cop))),
            flecha()
          )
        )
      )
    );
  });
}

cargar();
