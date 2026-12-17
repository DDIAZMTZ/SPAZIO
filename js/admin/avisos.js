// Lo que se ve cuando entra una reserva (tarjeta grande con alarma) y los ajustes de avisos de este equipo.
import { el, boton, ventana, toast, icono, I } from './ui.js';
import { hora, fechaLarga, ymdDe } from '../lib/format.js';
import { logoSrc } from '../lib/marca.js';
import * as alarma from './alarma.js';

const telefono = (t) => String(t || '').replace(/^\+57/, '').replace(/(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3');

// ---------- Tarjeta de reserva nueva ----------
// Es un <dialog> modal: queda encima de cualquier ventana abierta del panel. Esc o "Entendido" la cierran
// y apagan la alarma.
let abierta = null; // { nodo, lista, titulo, acciones, citas }

function cerrarAlerta() {
  alarma.detenerAlarma();
  if (abierta?.nodo.open) abierta.nodo.close();
}

function filaCita(c) {
  return el(
    'li',
    { class: 'alerta-reserva__cita' },
    el('strong', {}, c.customer_name),
    el('span', {}, c.service_name),
    el('span', { class: 'alerta-reserva__cuando' }, `${fechaLarga(ymdDe(c.starts_at))} · ${hora(c.starts_at)}`),
    c.customer_phone ? el('span', { class: 'sub' }, telefono(c.customer_phone)) : null
  );
}

function pintarAlerta(abrir) {
  const { lista, titulo, acciones, citas } = abierta;
  titulo.textContent = citas.length === 1 ? 'Nueva reserva' : `${citas.length} reservas nuevas`;
  lista.replaceChildren(...citas.slice(0, 3).map(filaCita));
  if (citas.length > 3) lista.append(el('li', { class: 'alerta-reserva__mas' }, `y ${citas.length - 3} más`));
  const ver = boton(citas.length === 1 ? 'Ver reserva' : 'Ver reservas', {
    clase: 'btn',
    onclick: () => {
      const una = citas.length === 1 ? citas[0] : null;
      cerrarAlerta();
      abrir(una);
    },
  });
  acciones.replaceChildren(boton('Entendido', { clase: 'btn btn--borde', onclick: cerrarAlerta }), ver);
  ver.focus({ preventScroll: true });
}

// Muestra (o actualiza) la tarjeta y hace sonar la alarma. abrir(cita|null) lleva a la reserva o a la lista.
export function alertaReserva(nuevas, abrir) {
  alarma.sonarAlarma();
  if (abierta) {
    abierta.citas = [...nuevas, ...abierta.citas];
    return pintarAlerta(abrir);
  }
  const titulo = el('h2', { id: 'alerta-titulo' });
  const lista = el('ul', { class: 'alerta-reserva__lista' });
  const acciones = el('div', { class: 'alerta-reserva__acciones' });
  const nodo = el(
    'dialog',
    { class: 'alerta-reserva', role: 'alertdialog', 'aria-labelledby': 'alerta-titulo' },
    el('div', { class: 'alerta-reserva__campana', 'aria-hidden': 'true' }, el('span', {}), el('span', {}), icono(I.campana)),
    titulo,
    el('p', { class: 'alerta-reserva__origen' }, 'Llegó desde la web y espera tu confirmación.'),
    lista,
    acciones
  );
  nodo.addEventListener('close', () => {
    alarma.detenerAlarma();
    nodo.remove();
    abierta = null;
  });
  abierta = { nodo, lista, titulo, acciones, citas: [...nuevas] };
  document.body.append(nodo);
  nodo.showModal();
  pintarAlerta(abrir);
}

// Aviso del sistema para cuando el panel está en otra pestaña o el celular en otra app.
export function avisoSistema(nuevas) {
  const c = nuevas[0];
  const titulo = nuevas.length === 1 ? 'Nueva reserva en Spazio' : `${nuevas.length} reservas nuevas en Spazio`;
  const cuerpo = `${c.customer_name} · ${c.service_name}, ${fechaLarga(ymdDe(c.starts_at))} a las ${hora(c.starts_at)}`;
  return alarma.avisoDelSistema(titulo, cuerpo, { tag: 'reserva-nueva', icono: new URL(logoSrc(), location.href).href });
}

// ---------- Campana de la barra: muestra si falta algo para que suene ----------
export function estadoCampana(btn) {
  const p = alarma.preferencias();
  const falta = p.volumen !== 'silencio' && !alarma.sonidoListo();
  btn.classList.toggle('is-falta', falta);
  btn.classList.toggle('is-silencio', p.volumen === 'silencio');
  const t = p.volumen === 'silencio' ? 'Avisos sin sonido' : falta ? 'Toca para activar el sonido de las reservas' : 'Avisos de reservas';
  btn.title = t;
  btn.setAttribute('aria-label', t);
}

// ---------- Ajustes de avisos de este equipo ----------
function grupoRadio(nombre, opciones, actual, alCambiar) {
  return el(
    'div',
    { class: 'logo-opciones', role: 'radiogroup' },
    opciones.map(([valor, texto]) =>
      el(
        'label',
        { class: 'logo-opcion' },
        el('input', { type: 'radio', name: nombre, value: valor, checked: valor === actual, onchange: () => alCambiar(valor) }),
        el('span', {}, texto)
      )
    )
  );
}

function interruptor(texto, ayuda, checked, alCambiar, disabled) {
  const input = el('input', { type: 'checkbox', class: 'switch', checked, disabled, onchange: (e) => alCambiar(e.target.checked, e.target) });
  return el('label', { class: 'ajuste' }, el('span', { class: 'ajuste__texto' }, el('strong', {}, texto), ayuda ? el('small', {}, ayuda) : null), input);
}

export function ajustesAvisos({ alCambiar } = {}) {
  const p = alarma.preferencias();
  const estadoSonido = el('p', { class: 'ajuste__estado', role: 'status' });
  const pintarSonido = () => {
    const ok = alarma.sonidoListo();
    estadoSonido.className = `ajuste__estado${ok ? ' is-ok' : ' is-falta'}`;
    estadoSonido.textContent = ok ? 'El sonido está activo en este equipo.' : 'El sonido está bloqueado hasta que toques "Probar alarma".';
  };
  pintarSonido();
  const quitar = alarma.alCambiarSonido(() => (pintarSonido(), alCambiar?.()));

  const probar = boton('Probar alarma', {
    clase: 'btn btn--sm',
    ico: I.campana,
    onclick: async () => {
      const ok = await alarma.probarAlarma();
      pintarSonido();
      alCambiar?.();
      if (!ok) toast('El navegador no dejó sonar la alarma. Sube el volumen y vuelve a intentarlo.', 'error');
    },
  });

  // Avisos del sistema
  const estadoSis = el('small', {});
  const botonSis = boton('Activar', { clase: 'btn btn--sm btn--borde' });
  const pintarSis = () => {
    const e = alarma.estadoAvisos();
    estadoSis.textContent =
      e === 'granted'
        ? 'Activados: te llegan aunque estés en otra pestaña o en otra app.'
        : e === 'denied'
          ? 'Bloqueados. Actívalos en los ajustes del navegador (candado junto a la dirección).'
          : e === 'no'
            ? 'Este navegador no los permite. En iPhone, instala el panel en la pantalla de inicio.'
            : 'Te llegan aunque estés en otra pestaña o en otra app.';
    botonSis.hidden = e !== 'default';
  };
  botonSis.addEventListener('click', async () => {
    await alarma.pedirAvisos();
    pintarSis();
    alCambiar?.();
  });
  pintarSis();

  // Instalar como app
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  let instalar = null;
  if (alarma.instalada()) instalar = el('p', { class: 'sub' }, 'El panel ya está instalado como app en este equipo.');
  else if (alarma.instalable())
    instalar = el(
      'div',
      { class: 'ajuste' },
      el('span', { class: 'ajuste__texto' }, el('strong', {}, 'Instalar como app'), el('small', {}, 'Queda con su ícono en el celular o el computador y abre a pantalla completa.')),
      boton('Instalar', {
        clase: 'btn btn--sm btn--borde',
        onclick: async () => {
          if (await alarma.instalarApp()) toast('Listo: el panel quedó instalado.');
        },
      })
    );
  else if (ios)
    instalar = el(
      'p',
      { class: 'sub' },
      'Para tenerlo como app en iPhone: abre el panel en Safari, toca Compartir y luego "Agregar a inicio". Así también te llegan los avisos.'
    );

  const vent = ventana({
    titulo: 'Avisos de reservas',
    subtitulo: 'Cómo te avisa este equipo cuando entra una reserva desde la web.',
    ancho: 'md',
    contenido: [
      el(
        'section',
        { class: 'ajustes-grupo' },
        el('h3', {}, 'Sonido'),
        grupoRadio(
          'alarma-volumen',
          [
            ['fuerte', 'Fuerte'],
            ['normal', 'Normal'],
            ['silencio', 'Sin sonido'],
          ],
          p.volumen,
          (v) => {
            alarma.guardarPreferencias({ volumen: v });
            if (v !== 'silencio') alarma.probarAlarma(v).then(pintarSonido);
            alCambiar?.();
          }
        ),
        interruptor('Repetir hasta que alguien la vea', 'Suena cada 4 segundos, hasta minuto y medio.', p.repetir, (v) => alarma.guardarPreferencias({ repetir: v })),
        el('div', { class: 'ajuste ajuste--fila' }, estadoSonido, probar)
      ),
      el(
        'section',
        { class: 'ajustes-grupo' },
        el('h3', {}, 'Avisos del sistema'),
        el('div', { class: 'ajuste' }, el('span', { class: 'ajuste__texto' }, el('strong', {}, 'Notificaciones'), estadoSis), botonSis)
      ),
      el(
        'section',
        { class: 'ajustes-grupo' },
        el('h3', {}, 'Celular o tablet de recepción'),
        interruptor(
          'Mantener la pantalla encendida',
          alarma.pantallaPosible() ? 'Mientras el panel esté abierto la pantalla no se apaga, y así la alarma siempre suena.' : 'Este navegador no lo permite.',
          p.pantalla && alarma.pantallaPosible(),
          async (v, input) => {
            alarma.guardarPreferencias({ pantalla: v });
            if (v && !(await alarma.mantenerPantalla(true))) {
              input.checked = false;
              alarma.guardarPreferencias({ pantalla: false });
              toast('No se pudo mantener la pantalla encendida en este navegador.', 'error');
            }
          },
          !alarma.pantallaPosible()
        ),
        instalar
      ),
      el(
        'p',
        { class: 'aviso aviso--info' },
        'La alarma suena mientras el panel esté abierto, en pantalla o en otra pestaña. Si el celular se bloquea o cierras el panel, no puede sonar: para recepción, deja el panel abierto con la pantalla encendida y el volumen arriba.'
      ),
    ],
    acciones: [boton('Listo', { clase: 'btn', onclick: () => vent.cerrar() })],
    alCerrar: () => {
      quitar();
      alCambiar?.();
    },
  });
}
