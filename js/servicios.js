// /servicios: si el sistema está activo, el catálogo se lee de la base de datos (solo columnas públicas).
// Si no, queda el catálogo escrito en el HTML.
import { configurado } from './lib/supabase.js';
import { el, vaciar } from './lib/dom.js';
import { precio, duracion } from './lib/format.js';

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
          el('h3', {}, s.name),
          s.description ? el('p', {}, s.description) : null,
          el('div', { class: 'servicio__meta' }, el('span', {}, duracion(s.duration_min)), el('span', { class: 'precio' }, precio(s.price_cop))),
          el('a', { class: 'btn btn--sm', href: `/reservar?servicio=${encodeURIComponent(s.id)}`, "aria-label": `Reservar ${s.name}` }, "Reservar")
        )
      )
    );
  });
}

cargar();
