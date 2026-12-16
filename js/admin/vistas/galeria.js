// Galería: fotos de trabajos reales que se ven en /reservar#galeria. Solo administración.
import * as api from '../api.js';
import { el, vaciar, I, boton, ventana, campo, mostrarAviso, trabajando, toast, vacio, confirmar } from '../ui.js';
import { prepararFoto, TIPOS_ACEPTADOS } from '../imagen.js';

const MAX_LOTE = 12;
const MAX_WEB = 24; // public_gallery devuelve hasta 24 fotos visibles
const ETIQUETAS = ['Cabello', 'Rehabilitación capilar', 'Uñas', 'Facial', 'Maquillaje', 'Cejas y pestañas', 'Nuestro salón'];

function sugerencias(id) {
  return el('datalist', { id }, ETIQUETAS.map((t) => el('option', { value: t })));
}
const limpiar = (t) => t.replace(/\s+/g, ' ').trim();

// ---------- Subir fotos ----------
function elegirArchivos(ctx, fotos) {
  const input = el('input', { type: 'file', accept: TIPOS_ACEPTADOS, multiple: true, hidden: true });
  input.addEventListener('change', () => {
    const archivos = [...input.files];
    input.remove();
    if (archivos.length) dialogoSubir(ctx, fotos, archivos);
  });
  document.body.append(input);
  input.click();
}

function dialogoSubir(ctx, fotos, archivos) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const sobran = archivos.length > MAX_LOTE;
  const lote = archivos.slice(0, MAX_LOTE);
  const urls = lote.map((f) => URL.createObjectURL(f));
  const filas = lote.map((archivo, i) => {
    const etiqueta = el('input', { type: 'text', maxlength: '40', list: 'gal-etiquetas', placeholder: 'Ej.: Uñas' });
    const desc = el('input', { type: 'text', maxlength: '160', placeholder: 'Ej.: Manicure semipermanente en tono vino' });
    const estado = el('span', { class: 'gal-subir__estado', 'aria-live': 'polite' });
    return {
      archivo,
      etiqueta,
      desc,
      estado,
      nodo: el(
        'li',
        { class: 'gal-subir__fila' },
        el('img', { class: 'gal-subir__mini', src: urls[i], alt: '' }),
        el('div', { class: 'gal-subir__campos' }, campo('Etiqueta', etiqueta), campo('Qué se ve en la foto', desc, 'Lo leen las personas que usan lector de pantalla.')),
        estado
      ),
    };
  });
  // Copiar la etiqueta de la primera foto a las vacías ahorra escribir lo mismo varias veces.
  filas[0].etiqueta.addEventListener('change', () => {
    filas.slice(1).forEach((f) => {
      if (!f.etiqueta.value) f.etiqueta.value = filas[0].etiqueta.value;
    });
  });
  const visible = el('input', { type: 'checkbox', checked: true });
  const subir = boton(lote.length === 1 ? 'Subir foto' : `Subir ${lote.length} fotos`, { clase: 'btn' });
  const vent = ventana({
    titulo: lote.length === 1 ? 'Subir una foto' : `Subir ${lote.length} fotos`,
    subtitulo: 'Se reducen y se convierten a WebP antes de subirse. Se les quita la ubicación y los datos de la cámara.',
    ancho: 'lg',
    contenido: [
      sobran ? el('p', { class: 'aviso aviso--info' }, `Elegiste ${archivos.length} fotos. Se suben ${MAX_LOTE} por vez; después puedes subir el resto.`) : null,
      aviso,
      sugerencias('gal-etiquetas'),
      el('ul', { class: 'gal-subir' }, filas.map((f) => f.nodo)),
      el('label', { class: 'check' }, visible, el('span', {}, 'Mostrarlas en la web apenas se suban')),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), subir],
    alCerrar: () => urls.forEach((u) => URL.revokeObjectURL(u)),
  });

  subir.addEventListener('click', () => {
    let falta = false;
    for (const f of filas) {
      const ok1 = limpiar(f.etiqueta.value).length >= 2;
      const ok2 = limpiar(f.desc.value).length >= 3;
      f.etiqueta.setAttribute('aria-invalid', String(!ok1));
      f.desc.setAttribute('aria-invalid', String(!ok2));
      if (!ok1 || !ok2) falta = true;
    }
    if (falta) return mostrarAviso(aviso, 'error', 'Escribe la etiqueta y qué se ve en cada foto.');
    mostrarAviso(aviso, 'error', '');
    // Las nuevas quedan de primeras en la web.
    const minimo = fotos.reduce((m, f) => Math.min(m, f.sort_order), 0);
    return trabajando(subir, async () => {
      let subidas = 0;
      for (const [i, f] of filas.entries()) {
        if (f.hecha) continue;
        f.estado.textContent = 'Subiendo…';
        let ruta = null;
        try {
          const foto = await prepararFoto(f.archivo);
          ruta = await api.subirArchivo('galeria', foto);
          await api.crearFoto({
            salon_id: ctx.salonId,
            path: ruta,
            caption: limpiar(f.etiqueta.value),
            alt: limpiar(f.desc.value),
            width: foto.width,
            height: foto.height,
            sort_order: minimo - filas.length + i,
            active: visible.checked,
          });
          f.hecha = true;
          f.estado.textContent = 'Lista';
          f.nodo.classList.add('is-lista');
          subidas++;
        } catch (err) {
          if (ruta) await api.borrarArchivo(ruta);
          f.estado.textContent = 'No se subió';
          mostrarAviso(aviso, 'error', `${f.archivo.name}: ${err.message}`);
          if (subidas) ctx.recargar();
          return;
        }
      }
      vent.cerrar();
      toast(subidas === 1 ? 'Foto subida.' : `${subidas} fotos subidas.`);
      ctx.recargar();
    });
  });
}

// ---------- Editar ----------
function editar(ctx, f) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const etiqueta = el('input', { type: 'text', maxlength: '40', list: 'gal-etiquetas-e', value: f.caption });
  const desc = el('input', { type: 'text', maxlength: '160', value: f.alt });
  const visible = el('input', { type: 'checkbox', checked: f.active });
  const guardar = boton('Guardar cambios', { clase: 'btn' });
  const vent = ventana({
    titulo: 'Editar foto',
    ancho: 'md',
    contenido: [
      aviso,
      el('img', { class: 'gal-editar__foto', src: api.urlFoto(f.path), alt: '' }),
      sugerencias('gal-etiquetas-e'),
      campo('Etiqueta', etiqueta),
      campo('Qué se ve en la foto', desc, 'Lo leen las personas que usan lector de pantalla.'),
      el('label', { class: 'check' }, visible, el('span', {}, 'Visible en la web')),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });
  guardar.addEventListener('click', () => {
    const datos = { caption: limpiar(etiqueta.value), alt: limpiar(desc.value), active: visible.checked };
    if (datos.caption.length < 2 || datos.alt.length < 3) return mostrarAviso(aviso, 'error', 'Escribe la etiqueta y qué se ve en la foto.');
    return trabajando(guardar, async () => {
      try {
        await api.editarFoto(f.id, datos);
        vent.cerrar();
        toast('Foto actualizada.');
        ctx.recargar();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
}

// Mueve una foto un puesto y renumera el orden (10, 20, 30…) solo donde cambió.
async function mover(ctx, fotos, i, paso) {
  const j = i + paso;
  if (j < 0 || j >= fotos.length) return;
  const orden = [...fotos];
  [orden[i], orden[j]] = [orden[j], orden[i]];
  try {
    await Promise.all(orden.map((f, k) => ((k + 1) * 10 !== f.sort_order ? api.editarFoto(f.id, { sort_order: (k + 1) * 10 }) : null)));
  } catch (err) {
    toast(err.message, 'error');
  }
  ctx.recargar();
}

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  const fotos = await api.galeria();
  if (!silencioso) accion.append(boton('Subir fotos', { clase: 'btn btn--sm', ico: I.mas, onclick: () => elegirArchivos(ctx, fotos) }));
  const visibles = fotos.filter((f) => f.active).length;

  const resumen = el(
    'div',
    { class: 'aviso aviso--info gal-resumen' },
    el(
      'p',
      {},
      fotos.length
        ? `${visibles} ${visibles === 1 ? 'foto visible' : 'fotos visibles'} en la web${fotos.length > visibles ? ` y ${fotos.length - visibles} ${fotos.length - visibles === 1 ? 'oculta' : 'ocultas'}` : ''}. `
        : '',
      visibles < 6
        ? 'Mientras tengas menos de 6 fotos visibles, la web completa la galería con las fotos actuales del salón.'
        : `La web muestra las primeras ${MAX_WEB} en este orden.`
    ),
    el('a', { class: 'btn btn--borde btn--sm', href: '/reservar#galeria', target: '_blank', rel: 'noopener' }, 'Ver en la web')
  );

  const tarjetas = fotos.map((f, i) =>
    el(
      'li',
      { class: `gal-item${f.active ? '' : ' fila--inactiva'}` },
      el(
        'div',
        { class: 'gal-item__foto' },
        el('img', { src: api.urlFoto(f.path), alt: f.alt, width: String(f.width), height: String(f.height), loading: 'lazy' }),
        f.active ? null : el('span', { class: 'badge badge--cancelled gal-item__oculta' }, 'Oculta')
      ),
      el('div', { class: 'gal-item__info' }, el('strong', {}, f.caption), el('span', { class: 'sub' }, f.alt)),
      el(
        'div',
        { class: 'gal-item__acciones' },
        boton('', { clase: 'icon-btn', ico: I.izq, titulo: `Mover antes: ${f.caption}`, disabled: i === 0, onclick: () => mover(ctx, fotos, i, -1) }),
        boton('', { clase: 'icon-btn', ico: I.der, titulo: `Mover después: ${f.caption}`, disabled: i === fotos.length - 1, onclick: () => mover(ctx, fotos, i, 1) }),
        el('input', {
          type: 'checkbox',
          class: 'switch',
          checked: f.active,
          'aria-label': `Visible en la web: ${f.caption}`,
          title: 'Visible en la web',
          onchange: async (e) => {
            const valor = e.target.checked;
            try {
              await api.editarFoto(f.id, { active: valor });
              toast(valor ? 'Foto visible en la web.' : 'Foto oculta de la web.');
              ctx.recargar();
            } catch (err) {
              e.target.checked = !valor;
              toast(err.message, 'error');
            }
          },
        }),
        boton('', { clase: 'icon-btn', ico: I.editar, titulo: `Editar: ${f.caption}`, onclick: () => editar(ctx, f) }),
        boton('', {
          clase: 'icon-btn icon-btn--peligro',
          ico: I.borrar,
          titulo: `Borrar: ${f.caption}`,
          onclick: async () => {
            const ok = await confirmar({ titulo: '¿Borrar esta foto?', texto: 'Se quita de la web y se borra el archivo. No se puede deshacer.', si: 'Sí, borrar', peligro: true });
            if (!ok) return;
            try {
              await api.borrarFoto(f);
              toast('Foto borrada.');
              ctx.recargar();
            } catch (err) {
              toast(err.message, 'error');
            }
          },
        })
      )
    )
  );

  vaciar(raiz).append(
    resumen,
    fotos.length
      ? el('ul', { class: 'gal-admin' }, tarjetas)
      : el(
          'section',
          { class: 'tarjeta' },
          vacio(
            'Todavía no has subido fotos. Sube fotos de trabajos reales: aparecen en la sección "Nuestro trabajo" de la web.',
            boton('Subir fotos', { clase: 'btn btn--sm', ico: I.mas, onclick: () => elegirArchivos(ctx, fotos) })
          )
        )
  );
}
