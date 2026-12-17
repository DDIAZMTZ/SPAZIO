// Ventana flotante de Ingresar: primero se elige cómo entrar (cliente o rol del equipo) y luego,
// en la misma ventana, Mis reservas (nombre + celular) o el inicio de sesión del panel.
import { el, vaciar, mostrarAviso } from './lib/dom.js';
import { logoSrc } from './lib/marca.js';
import { conSecador } from './lib/clave.js';
import * as v from './lib/validate.js';

const ROLES = {
  admin: { nombre: 'Administración', hace: 'Servicios, precios, horarios, usuarios y reportes.', ico: ['M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z', 'M9 12l2 2 4-4'] },
  reception: { nombre: 'Recepción', hace: 'Agenda, reservas y registro de clientes.', ico: ['M7 3v3M17 3v3M4 9h16', 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z'] },
  professional: { nombre: 'Profesional', hace: 'Tu agenda del día, tus servicios y tu horario.', ico: ['M6 6a2.5 2.5 0 1 0 0 .1M6 18a2.5 2.5 0 1 0 0 .1', 'M8 7.5L20 17M8 16.5L20 7'] },
};
const I = {
  cerrar: 'M6 6l12 12M18 6L6 18',
  izq: 'M15 5l-7 7 7 7',
  der: 'M9 5l7 7-7 7',
  cal: ['M7 3v3M17 3v3M4 9h16', 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M8.5 14.5l2.2 2.2 4.8-4.8'],
};

const SVG = 'http://www.w3.org/2000/svg';
function icono(d, clase = 'ag-ico') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', clase);
  for (const trazo of [].concat(d)) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', trazo);
    svg.append(p);
  }
  return svg;
}

let ui = null;

function cargarCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = el('link', { rel: 'stylesheet', href });
    link.addEventListener('load', resolve);
    link.addEventListener('error', resolve);
    document.head.append(link);
  });
}

function crearUI() {
  const titulo = el('h2', { id: 'ing-titulo' }, 'Ingresar');
  const eyebrow = el('p', { class: 'ag__eyebrow' }, 'Spazio Beauty & Nails');
  const cerrar = el('button', { class: 'ag__cerrar', type: 'button', 'aria-label': 'Cerrar' }, icono(I.cerrar));
  const cuerpo = el('div', { class: 'ag__cuerpo' });
  const dialog = el(
    'dialog',
    { class: 'ag ing', 'aria-labelledby': 'ing-titulo' },
    el(
      'div',
      { class: 'ag__marco' },
      el(
        'header',
        { class: 'ag__cabeza' },
        el('div', { class: 'ag__marca' }, el('img', { src: logoSrc(), alt: '', width: '52', height: '52' }), el('div', {}, eyebrow, titulo)),
        cerrar
      ),
      cuerpo
    )
  );
  document.body.append(dialog);
  cerrar.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('close', () => {
    if (!document.querySelector('dialog.ag[open]')) document.documentElement.classList.remove('ag-abierto');
  });
  return { dialog, cuerpo, titulo, eyebrow };
}

function encabezado(eyebrow, titulo) {
  ui.eyebrow.textContent = eyebrow;
  ui.titulo.textContent = titulo;
}

function volver() {
  return el('button', { class: 'ing-volver', type: 'button', onclick: () => vistaInicio() }, icono(I.izq), 'Volver');
}

// ---------- 1. ¿Cómo quieres entrar? ----------
function vistaInicio() {
  encabezado('Spazio Beauty & Nails', 'Ingresar');
  const opcionRol = (id) =>
    el(
      'button',
      { type: 'button', class: 'ing-rol', onclick: () => vistaLogin(id) },
      el('span', { class: `ing-rol__ico ing-rol__ico--${id}` }, icono(ROLES[id].ico)),
      el('span', { class: 'ing-rol__txt' }, el('strong', {}, ROLES[id].nombre), el('span', {}, ROLES[id].hace)),
      icono(I.der, 'ag-ico ing-rol__flecha')
    );
  vaciar(ui.cuerpo).append(
    el('h3', { class: 'ag__titulo', tabindex: '-1' }, '¿Cómo quieres entrar?'),
    el('p', { class: 'ag__sub' }, 'Elige una opción para continuar.'),
    el(
      'button',
      { type: 'button', class: 'ing-cliente', onclick: () => vistaCliente() },
      el('img', { class: 'ing-cliente__foto', src: '/img/servicio-esmalte.webp', alt: '', width: '120', height: '120' }),
      el(
        'span',
        { class: 'ing-cliente__txt' },
        el('span', { class: 'ing-cliente__etq' }, 'Soy cliente'),
        el('strong', {}, 'Mis reservas'),
        el('span', {}, 'Mira, reagenda o cancela tus citas con tu nombre y tu celular. Sin contraseña.')
      ),
      icono(I.der, 'ag-ico ing-cliente__flecha')
    ),
    el('p', { class: 'ing-separador' }, el('span', {}, 'Equipo del salón')),
    el('div', { class: 'ing-roles' }, opcionRol('admin'), opcionRol('reception'), opcionRol('professional'))
  );
  ui.cuerpo.querySelector('.ag__titulo').focus({ preventScroll: true });
}

// ---------- 2a. Mis reservas ----------
async function vistaCliente() {
  encabezado('Soy cliente', 'Mis reservas');
  const zona = el('div', { class: 'mr' }, el('p', { class: 'aviso aviso--info' }, 'Cargando…'));
  vaciar(ui.cuerpo).append(
    volver(),
    el('h3', { class: 'ag__titulo', tabindex: '-1' }, 'Consulta tus reservas'),
    el('p', { class: 'ag__sub' }, 'Escribe el nombre y el celular con los que reservaste.'),
    zona
  );
  const { montarMisReservas } = await import('./mis-reservas.js');
  montarMisReservas(zona);
  zona.querySelector('input')?.focus();
}

// ---------- 2b. Inicio de sesión del equipo ----------
async function vistaLogin(rol, { modo = 'ingresar' } = {}) {
  const r = ROLES[rol];
  encabezado('Equipo del salón', `Ingreso de ${r.nombre}`);
  const aviso = el('div', { class: 'aviso', role: 'alert', hidden: true });
  const email = el('input', { id: 'ing-email', type: 'email', autocomplete: 'username', required: true, maxlength: '160' });
  const clave = el('input', { id: 'ing-clave', type: 'password', autocomplete: 'current-password', required: true, maxlength: '72' });
  const enviar = el('button', { class: 'btn btn--lg', type: 'submit' }, modo === 'ingresar' ? 'Ingresar' : 'Enviar enlace');
  const form = el(
    'form',
    { class: 'form ing-form', novalidate: true },
    el('div', { class: 'campo' }, el('label', { for: 'ing-email' }, 'Correo electrónico'), email),
    modo === 'ingresar' ? el('div', { class: 'campo' }, el('label', { for: 'ing-clave' }, 'Contraseña'), conSecador(clave).nodo) : null,
    aviso,
    enviar,
    modo === 'ingresar'
      ? el('button', { class: 'btn btn--texto', type: 'button', onclick: () => vistaLogin(rol, { modo: 'recuperar' }) }, '¿Olvidaste tu contraseña?')
      : el('button', { class: 'btn btn--texto', type: 'button', onclick: () => vistaLogin(rol) }, 'Volver a ingresar')
  );
  form.addEventListener('input', (e) => {
    e.target.setAttribute('aria-invalid', 'false');
    mostrarAviso(aviso, 'error', '');
  });
  vaciar(ui.cuerpo).append(
    volver(),
    el(
      'div',
      { class: 'ing-login__cabeza' },
      el('span', { class: `ing-rol__ico ing-rol__ico--${rol}` }, icono(r.ico)),
      el('div', {}, el('h3', { class: 'ag__titulo', tabindex: '-1' }, r.nombre), el('p', { class: 'ag__sub' }, modo === 'ingresar' ? 'Entra con el correo y la contraseña que te asignó la administración.' : 'Te enviaremos un enlace para crear una contraseña nueva.'))
    ),
    form
  );
  email.focus();

  // La librería se empieza a cargar ya, pero el envío se captura desde el primer momento
  const libreria = import('./lib/supabase.js');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (enviar.disabled) return;
    const { supabase, configurado } = await libreria;
    if (!configurado) return mostrarAviso(aviso, 'error', 'El ingreso no está disponible en este momento.');
    const correo = v.email(email.value);
    if (!v.marcar(email, Boolean(correo))) return mostrarAviso(aviso, 'error', 'Escribe un correo válido.'), email.focus();
    enviar.disabled = true;

    if (modo === 'recuperar') {
      await supabase.auth.resetPasswordForEmail(correo, { redirectTo: `${location.origin}/admin` }).catch(() => {});
      // misma respuesta exista o no el correo
      mostrarAviso(aviso, 'ok', 'Si el correo pertenece al equipo, te llegará un enlace para crear una contraseña nueva.');
      enviar.disabled = false;
      return;
    }

    if (!v.marcar(clave, clave.value.length > 0)) {
      enviar.disabled = false;
      return mostrarAviso(aviso, 'error', 'Escribe tu contraseña.'), clave.focus();
    }
    enviar.textContent = 'Ingresando…';
    const { data, error } = await supabase.auth.signInWithPassword({ email: correo, password: clave.value });
    if (error || !data?.user) {
      enviar.disabled = false;
      enviar.textContent = 'Ingresar';
      return mostrarAviso(aviso, 'error', /invalid/i.test(error?.message || '') ? 'Correo o contraseña incorrectos.' : 'No pudimos ingresar. Revisa tu conexión e inténtalo de nuevo.');
    }
    const { data: perfil } = await supabase.from('profiles').select('role, active').eq('id', data.user.id).maybeSingle();
    if (!perfil || !perfil.active || !ROLES[perfil.role]) {
      await supabase.auth.signOut();
      enviar.disabled = false;
      enviar.textContent = 'Ingresar';
      return mostrarAviso(aviso, 'error', 'Esta cuenta no tiene acceso al panel del salón.');
    }
    enviar.textContent = 'Abriendo el panel…';
    location.href = '/admin';
  });
}

// ---------- Entrada pública ----------
// vista: 'inicio' (elegir) o 'cliente' (Mis reservas directo)
export async function abrirIngreso({ vista = 'inicio' } = {}) {
  await Promise.all([cargarCss('/css/agendar.css'), cargarCss('/css/ingreso.css')]);
  if (!ui) ui = crearUI();
  document.documentElement.classList.add('ag-abierto');
  if (!ui.dialog.open) ui.dialog.showModal();
  if (vista === 'cliente') vistaCliente();
  else vistaInicio();
}
