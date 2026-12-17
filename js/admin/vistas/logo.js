// Logo: la administración cambia el logo del salón y lo ve como queda en la web antes de guardarlo.
import * as api from '../api.js';
import { el, vaciar, I, boton, ventana, mostrarAviso, trabajando, toast, confirmar } from '../ui.js';
import { abrirLogo, dibujarLogo, prepararLogo, TIPOS_LOGO } from '../imagen.js';
import { urlLogo, recordarLogo, LOGO_DEFECTO } from '../../lib/marca.js';

const AJUSTES = [
  { id: 'completo', texto: 'Logo completo', ayuda: 'Se ve entero dentro del círculo.' },
  { id: 'cubrir', texto: 'Llenar el círculo', ayuda: 'Ocupa todo el círculo; las esquinas se recortan.' },
];
const FONDOS = [
  { id: 'transparente', texto: 'Sin fondo' },
  { id: 'crema', texto: 'Crema' },
  { id: 'blanco', texto: 'Blanco' },
  { id: 'vino', texto: 'Vino' },
];

// Cómo se ve el logo en la web: encabezado claro, pie oscuro, ventana de reservas e ícono de la pestaña.
function muestras() {
  const img = (clase, lado) => el('img', { class: clase, alt: '', width: String(lado), height: String(lado) });
  const imgs = [
    img('logo-muestra__emblema', 64),
    img('logo-muestra__emblema logo-muestra__emblema--pie', 76),
    img('logo-muestra__emblema logo-muestra__emblema--ventana', 44),
    img('logo-muestra__pestana', 16),
  ];
  const nodo = el(
    'div',
    { class: 'logo-muestras' },
    el(
      'figure',
      { class: 'logo-muestra logo-muestra--encabezado' },
      el('div', { class: 'logo-muestra__marca' }, imgs[0], el('span', {}, el('strong', {}, 'Spazio'), el('small', {}, 'Beauty & Nails'))),
      el('figcaption', {}, 'Encabezado de la web')
    ),
    el(
      'figure',
      { class: 'logo-muestra logo-muestra--pie' },
      el('div', { class: 'logo-muestra__marca' }, imgs[1], el('span', {}, el('strong', {}, 'Spazio'), el('small', {}, 'Beauty & Nails'))),
      el('figcaption', {}, 'Pie de página y panel')
    ),
    el(
      'figure',
      { class: 'logo-muestra logo-muestra--ventana' },
      el('div', { class: 'logo-muestra__marca' }, imgs[2], el('span', {}, el('small', {}, 'Spazio Beauty & Nails'), el('strong', {}, 'Agenda tu cita'))),
      el('figcaption', {}, 'Ventana de reservas')
    ),
    el(
      'figure',
      { class: 'logo-muestra logo-muestra--pestana' },
      el('div', { class: 'logo-muestra__marca' }, el('div', { class: 'logo-muestra__tab' }, imgs[3], el('span', {}, 'Spazio Beauty & Nails'))),
      el('figcaption', {}, 'Pestaña del navegador')
    )
  );
  return { nodo, poner: (src) => imgs.forEach((i) => (i.src = src)) };
}

function opciones(nombre, lista, actual, alCambiar) {
  return el(
    'div',
    { class: 'logo-opciones', role: 'radiogroup' },
    lista.map((o) =>
      el(
        'label',
        { class: `logo-opcion logo-opcion--${o.id}` },
        el('input', { type: 'radio', name: nombre, value: o.id, checked: o.id === actual, onchange: () => alCambiar(o.id) }),
        el('span', {}, o.texto)
      )
    )
  );
}

function elegirArchivo(ctx, rutaActual) {
  const input = el('input', { type: 'file', accept: TIPOS_LOGO, hidden: true });
  input.addEventListener('change', async () => {
    const archivo = input.files[0];
    input.remove();
    if (!archivo) return;
    try {
      dialogoLogo(ctx, rutaActual, await abrirLogo(archivo));
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  document.body.append(input);
  input.click();
}

function dialogoLogo(ctx, rutaActual, abierto) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const elegido = { ajuste: 'completo', fondo: 'transparente' };
  const lienzo = el('canvas', { width: '256', height: '256' });
  const vista = muestras();
  const repintar = () => {
    dibujarLogo(lienzo, abierto, elegido);
    vista.poner(lienzo.toDataURL('image/png'));
  };
  const guardar = boton('Usar este logo', { clase: 'btn' });
  const vent = ventana({
    titulo: 'Nuevo logo',
    subtitulo: 'Así se verá en la web. Elige cómo encaja en el círculo y el fondo detrás del logo.',
    ancho: 'lg',
    contenido: [
      aviso,
      el(
        'div',
        { class: 'logo-ajustes' },
        el('fieldset', {}, el('legend', {}, 'Cómo encaja'), opciones('logo-ajuste', AJUSTES, elegido.ajuste, (v) => ((elegido.ajuste = v), repintar()))),
        el('fieldset', {}, el('legend', {}, 'Fondo'), opciones('logo-fondo', FONDOS, elegido.fondo, (v) => ((elegido.fondo = v), repintar())))
      ),
      el('p', { class: 'sub' }, 'Funciona mejor un logo cuadrado o redondo, en PNG con fondo transparente.'),
      vista.nodo,
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
    alCerrar: () => URL.revokeObjectURL(abierto.url),
  });
  repintar();

  guardar.addEventListener('click', () =>
    trabajando(guardar, async () => {
      let ruta = null;
      try {
        ruta = await api.subirArchivo('marca', await prepararLogo(abierto, elegido));
        const antes = await api.cambiarLogo(ruta);
        if (antes && antes !== ruta) await api.borrarArchivo(antes);
        recordarLogo(ruta);
        vent.cerrar();
        toast('Logo actualizado. Ya se ve en la web.');
        ctx.recargar();
      } catch (err) {
        if (ruta && ruta !== rutaActual) await api.borrarArchivo(ruta);
        mostrarAviso(aviso, 'error', err.message);
      }
    })
  );
}

async function volverAlOriginal(ctx) {
  const ok = await confirmar({
    titulo: '¿Volver al logo original?',
    texto: 'La web vuelve a mostrar el logo de siempre y se borra el archivo del logo que subiste.',
    si: 'Sí, volver al original',
  });
  if (!ok) return;
  try {
    const antes = await api.cambiarLogo(null);
    if (antes) await api.borrarArchivo(antes);
    recordarLogo(null);
    toast('La web volvió al logo original.');
    ctx.recargar();
  } catch (err) {
    toast(err.message, 'error');
  }
}

export async function render(raiz, ctx) {
  const ruta = await api.logoActual();
  // Si otra persona lo cambió desde otro equipo, este navegador también se pone al día.
  recordarLogo(ruta);
  const cambiar = () => elegirArchivo(ctx, ruta);

  const vista = muestras();
  vista.poner(urlLogo(ruta) || LOGO_DEFECTO);

  vaciar(raiz).append(
    el(
      'section',
      { class: 'tarjeta logo-admin' },
      el(
        'div',
        { class: 'logo-admin__cabeza' },
        el(
          'div',
          {},
          el('h2', {}, ruta ? 'Logo actual' : 'Logo original'),
          el('p', { class: 'sub' }, 'Aparece en el encabezado y el pie de la web, en las ventanas de reserva, en este panel y en el ícono de la pestaña.')
        ),
        el(
          'div',
          { class: 'logo-admin__acciones' },
          boton('Cambiar logo', { clase: 'btn btn--sm', ico: I.editar, onclick: cambiar }),
          ruta ? boton('Volver al original', { clase: 'btn btn--borde btn--sm', onclick: () => volverAlOriginal(ctx) }) : null,
          el('a', { class: 'btn btn--borde btn--sm', href: '/', target: '_blank', rel: 'noopener' }, 'Ver en la web')
        )
      ),
      vista.nodo
    ),
    el(
      'p',
      { class: 'aviso aviso--info' },
      'Quien entre a la web después del cambio ve el logo nuevo de una vez. Quien ya la tenía abierta lo ve al recargar la página. Las vistas previas que ya se compartieron en WhatsApp o redes conservan la imagen anterior.'
    )
  );
}
