// Panel de Spazio (/admin): ingreso del personal, navegación, avisos en vivo de reservas nuevas.
import { supabase, configurado, hashInicial } from '../lib/supabase.js';
import * as api from './api.js';
import { el, vaciar, mostrarAviso, icono, I, toast, boton, cargando } from './ui.js';
import { hoyYmd, sumarDias, inicioDia } from '../lib/format.js';
import * as v from '../lib/validate.js';
import { logoSrc, sincronizarLogo } from '../lib/marca.js';
import { conSecador } from '../lib/clave.js';
import * as alarma from './alarma.js';
import { alertaReserva, avisoSistema, estadoCampana, ajustesAvisos } from './avisos.js';

const app = document.getElementById('app');

const ROLES = { admin: 'Administración', reception: 'Recepción', professional: 'Profesional' };
const SECCIONES = [
  { id: 'resumen', titulo: 'Resumen', ico: I.resumen, roles: ['admin', 'reception', 'professional'], carga: () => import('./vistas/resumen.js') },
  { id: 'agenda', titulo: 'Agenda', ico: I.agenda, roles: ['admin', 'reception', 'professional'], carga: () => import('./vistas/agenda.js') },
  { id: 'reservas', titulo: 'Reservas', ico: I.reservas, roles: ['admin', 'reception', 'professional'], carga: () => import('./vistas/reservas.js') },
  { id: 'ingresos', titulo: 'Ingresos', ico: I.ingresos, roles: ['admin'], carga: () => import('./vistas/ingresos.js') },
  { id: 'clientes', titulo: 'Clientes', ico: I.clientes, roles: ['admin', 'reception'], carga: () => import('./vistas/clientes.js') },
  { id: 'horarios', titulo: 'Horarios y cierres', tituloPro: 'Mi horario', ico: I.horarios, roles: ['admin', 'reception', 'professional'], carga: () => import('./vistas/horarios.js') },
  // Según la arquitectura: precios, servicios, promociones, galería, equipo, usuarios, reportes y auditoría son solo de administración.
  { id: 'servicios', titulo: 'Servicios y precios', ico: I.servicios, roles: ['admin'], carga: () => import('./vistas/servicios.js') },
  { id: 'promociones', titulo: 'Promociones', ico: I.promociones, roles: ['admin'], carga: () => import('./vistas/promociones.js') },
  { id: 'galeria', titulo: 'Galería', ico: I.galeria, roles: ['admin'], carga: () => import('./vistas/galeria.js') },
  { id: 'logo', titulo: 'Logo', ico: I.logo, roles: ['admin'], carga: () => import('./vistas/logo.js') },
  { id: 'equipo', titulo: 'Equipo', ico: I.equipo, roles: ['admin'], carga: () => import('./vistas/equipo.js') },
  { id: 'usuarios', titulo: 'Usuarios', ico: I.usuarios, roles: ['admin'], carga: () => import('./vistas/usuarios.js') },
  { id: 'reportes', titulo: 'Reportes', ico: I.reportes, roles: ['admin'], carga: () => import('./vistas/reportes.js') },
  { id: 'auditoria', titulo: 'Auditoría', ico: I.auditoria, roles: ['admin'], carga: () => import('./vistas/auditoria.js') },
];

const PRINCIPALES = {
  admin: ['resumen', 'agenda', 'reservas', 'ingresos'],
  reception: ['resumen', 'agenda', 'reservas', 'clientes'],
  professional: ['resumen', 'agenda', 'reservas', 'horarios'],
};
const CORTOS = { resumen: 'Inicio', horarios: 'Horario' };

const tituloDe = (s) => (ctx.rol === 'professional' && s.tituloPro) || s.titulo;

const ctx = {
  rol: null,
  perfil: null,
  salonId: null,
  servicios: [],
  categorias: [],
  profesionales: [],
  proServicios: [],
  horarioSalon: [],
  seccion: null,
  recargar: async () => {},
  recargarBase: async () => {},
};

// ---------- Ingreso ----------
// /ingresar enlaza aquí con ?rol=admin|reception|professional para mostrar a qué entra la persona.
const rolPedido = new URLSearchParams(location.search).get('rol');
function pantallaIngreso({ modo = 'ingresar', mensaje } = {}) {
  document.title = 'Ingresar · Panel Spazio';
  const aviso = el('div', { class: 'aviso', role: 'alert', hidden: true });
  const caja = el('div', { class: 'login__caja' });

  const formIngresar = () => {
    const email = el('input', { id: 'l-email', type: 'email', autocomplete: 'username', required: true, maxlength: '160' });
    const clave = el('input', { id: 'l-clave', type: 'password', autocomplete: 'current-password', required: true, maxlength: '72' });
    const enviar = el('button', { class: 'btn', type: 'submit' }, 'Ingresar');
    return el(
      'form',
      {
        class: 'form',
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          const correo = v.email(email.value);
          if (!v.marcar(email, Boolean(correo)) | !v.marcar(clave, clave.value.length > 0)) {
            mostrarAviso(aviso, 'error', 'Escribe tu correo y tu contraseña.');
            return;
          }
          alarma.desbloquearSonido(); // el toque en Ingresar también habilita el sonido de la alarma
          enviar.disabled = true;
          enviar.textContent = 'Ingresando…';
          try {
            await api.ingresar(correo, clave.value);
            await arrancar();
          } catch (err) {
            const credenciales = /invalid login|invalid_credentials|Invalid/i.test(err.codigo || '');
            mostrarAviso(aviso, 'error', credenciales ? 'Correo o contraseña incorrectos.' : err.message);
            enviar.disabled = false;
            enviar.textContent = 'Ingresar';
          }
        },
      },
      el('div', { class: 'campo' }, el('label', { for: 'l-email' }, 'Correo electrónico'), email),
      el('div', { class: 'campo' }, el('label', { for: 'l-clave' }, 'Contraseña'), conSecador(clave).nodo),
      enviar,
      el('button', { class: 'btn btn--texto', type: 'button', onclick: () => pintar('recuperar') }, '¿Olvidaste tu contraseña?')
    );
  };

  const formRecuperar = () => {
    const email = el('input', { id: 'r-email', type: 'email', autocomplete: 'username', required: true, maxlength: '160' });
    const enviar = el('button', { class: 'btn', type: 'submit' }, 'Enviar enlace');
    return el(
      'form',
      {
        class: 'form',
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          const correo = v.email(email.value);
          if (!v.marcar(email, Boolean(correo))) return mostrarAviso(aviso, 'error', 'Escribe un correo válido.');
          enviar.disabled = true;
          try {
            await api.recuperar(correo);
          } catch {
            /* misma respuesta para no revelar qué correos existen */
          }
          mostrarAviso(aviso, 'ok', 'Si el correo pertenece al equipo, te llegará un enlace para crear una contraseña nueva.');
          enviar.disabled = false;
        },
      },
      el('p', { class: 'login__texto' }, 'Escribe tu correo y te enviaremos un enlace para crear una contraseña nueva.'),
      el('div', { class: 'campo' }, el('label', { for: 'r-email' }, 'Correo electrónico'), email),
      enviar,
      el('button', { class: 'btn btn--texto', type: 'button', onclick: () => pintar('ingresar') }, 'Volver a ingresar')
    );
  };

  const formNueva = () => {
    const clave = el('input', { id: 'n-clave', type: 'password', autocomplete: 'new-password', required: true, minlength: '8', maxlength: '72' });
    const enviar = el('button', { class: 'btn', type: 'submit' }, 'Guardar contraseña');
    return el(
      'form',
      {
        class: 'form',
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          if (!v.marcar(clave, Boolean(v.clave(clave.value)))) return mostrarAviso(aviso, 'error', 'La contraseña debe tener entre 8 y 72 caracteres.');
          enviar.disabled = true;
          try {
            await api.nuevaClave(clave.value);
            history.replaceState(null, '', '/admin');
            toast('Contraseña actualizada.');
            await arrancar();
          } catch (err) {
            mostrarAviso(aviso, 'error', err.message);
            enviar.disabled = false;
          }
        },
      },
      el('p', { class: 'login__texto' }, 'Escribe tu nueva contraseña.'),
      el('div', { class: 'campo' }, el('label', { for: 'n-clave' }, 'Nueva contraseña'), conSecador(clave).nodo, el('span', { class: 'ayuda' }, 'Mínimo 8 caracteres.')),
      enviar
    );
  };

  function pintar(m) {
    mostrarAviso(aviso, 'error', '');
    const titulos = { ingresar: 'Ingresa al panel', recuperar: 'Recuperar contraseña', nueva: 'Nueva contraseña' };
    vaciar(caja).append(
      el('h1', {}, titulos[m]),
      el('p', { class: 'login__sub' }, ROLES[rolPedido] ? `Ingreso de ${ROLES[rolPedido]} · Spazio` : 'Solo para el equipo de Spazio.'),
      aviso,
      { ingresar: formIngresar, recuperar: formRecuperar, nueva: formNueva }[m]()
    );
    caja.querySelector('input')?.focus();
  }

  vaciar(app).append(
    el(
      'main',
      { class: 'login' },
      el(
        'section',
        { class: 'login__marca' },
        el('img', { src: logoSrc(), alt: '', width: '72', height: '72' }),
        el('p', { class: 'login__eyebrow' }, 'Spazio Beauty & Nails'),
        el('h2', {}, 'Panel de reservas'),
        el('p', {}, 'Recibe las reservas de la web al instante, confírmalas y gestiona la agenda del salón.')
      ),
      el('section', { class: 'login__panel' }, caja, el('a', { class: 'login__volver', href: '/' }, '← Volver al sitio'))
    )
  );
  pintar(modo);
  if (mensaje) mostrarAviso(aviso, mensaje.tipo, mensaje.texto);
}

// ---------- Estructura del panel ----------
let refs = null;

function estructura() {
  const visibles = SECCIONES.filter((s) => s.roles.includes(ctx.rol));
  const enlaces = visibles.map((s) =>
    el(
      'a',
      { class: 'nav-item', href: `#${s.id}`, dataset: { seccion: s.id } },
      icono(s.ico),
      el('span', {}, tituloDe(s)),
      s.id === 'reservas' ? el('span', { class: 'nav-item__cuenta', hidden: true, dataset: { pendientes: '' } }) : null
    )
  );
  const vivo = el('span', { class: 'vivo', title: 'Conectado: las reservas nuevas llegan solas' }, el('span', { class: 'vivo__punto' }), 'En vivo');
  const campana = boton('', { clase: 'icon-btn campana', ico: I.campana, titulo: 'Avisos de reservas', onclick: () => ajustesAvisos({ alCambiar: pintarSonido }) });
  campana.hidden = ctx.rol === 'professional';
  const menuBtn = boton('', { clase: 'icon-btn menu-panel', ico: I.menu, titulo: 'Menú', onclick: () => menu() });
  const avisoSonido = el(
    'button',
    { type: 'button', class: 'aviso-sonido', hidden: true, onclick: () => alarma.desbloquearSonido() },
    icono(I.campana),
    el('span', {}, 'Toca aquí para activar el sonido de las reservas')
  );
  // Celular: barra inferior con las cuatro secciones de todos los días y "Más" para el resto.
  const principales = (PRINCIPALES[ctx.rol] || []).map((id) => visibles.find((s) => s.id === id)).filter(Boolean);
  const mas = el(
    'button',
    { type: 'button', class: 'tabbar__item tabbar__mas', 'aria-expanded': 'false', 'aria-controls': 'menu-secciones', onclick: () => menu() },
    el('span', { class: 'tabbar__ico' }, icono(I.menu)),
    el('span', {}, 'Más')
  );
  const tabbar = el(
    'nav',
    { class: 'tabbar', 'aria-label': 'Secciones principales' },
    principales.map((s) =>
      el(
        'a',
        { class: 'tabbar__item', href: `#${s.id}`, dataset: { seccion: s.id } },
        el('span', { class: 'tabbar__ico' }, icono(s.ico), s.id === 'reservas' ? el('span', { class: 'tabbar__cuenta', hidden: true, dataset: { pendientes: '' } }) : null),
        el('span', {}, CORTOS[s.id] || tituloDe(s))
      )
    ),
    mas
  );
  const titulo = el('h1', { class: 'barra__titulo' });
  const accion = el('div', { class: 'barra__accion' });
  const contenido = el('main', { class: 'contenido', id: 'contenido', tabindex: '-1' });

  vaciar(app).append(
    el(
      'div',
      { class: 'panel-app' },
      el(
        'aside',
        { class: 'lateral', id: 'menu-secciones' },
        el('div', { class: 'lateral__asa', 'aria-hidden': 'true' }),
        el('a', { class: 'lateral__marca', href: '#resumen' }, el('img', { src: logoSrc(), alt: '', width: '40', height: '40' }), el('span', {}, el('strong', {}, 'Spazio'), el('small', {}, 'Panel de reservas'))),
        el('nav', { class: 'lateral__nav', 'aria-label': 'Secciones' }, enlaces),
        el(
          'div',
          { class: 'lateral__pie' },
          el('div', { class: 'usuario' }, el('span', { class: 'usuario__ini', 'aria-hidden': 'true' }, iniciales(ctx.perfil.full_name)), el('span', {}, el('strong', {}, ctx.perfil.full_name), el('small', {}, ROLES[ctx.rol]))),
          el('a', { class: 'nav-item', href: '/', target: '_blank', rel: 'noopener' }, icono(I.casa), el('span', {}, 'Ver sitio web')),
          el('button', { type: 'button', class: 'nav-item', onclick: cerrarSesion }, icono(I.salir), el('span', {}, 'Cerrar sesión'))
        )
      ),
      el('div', { class: 'velo', onclick: () => menu(false) }),
      el('div', { class: 'principal' }, el('header', { class: 'barra' }, menuBtn, titulo, el('div', { class: 'barra__der' }, vivo, campana, accion)), avisoSonido, contenido),
      tabbar
    )
  );
  refs = { titulo, accion, contenido, vivo, campana, avisoSonido, mas };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('nav-abierta')) menu(false);
  });
  pintarSonido();
}

// Menú con todas las secciones: cajón lateral en tablet, hoja que sube desde abajo en celular.
function menu(abrir = !document.body.classList.contains('nav-abierta')) {
  document.body.classList.toggle('nav-abierta', abrir);
  refs?.mas.setAttribute('aria-expanded', String(abrir));
}

// Mientras el dedo (o el mouse) está apoyado no se quita la franja del sonido: si se quitara, la página
// subiría, el botón tocado se correría y ese primer toque se perdería.
let tocando = false;
function pintarSonido() {
  if (!refs) return;
  estadoCampana(refs.campana);
  const ocultar = ctx.rol === 'professional' || alarma.preferencias().volumen === 'silencio' || alarma.sonidoListo();
  if (ocultar && tocando && !refs.avisoSonido.hidden) return;
  refs.avisoSonido.hidden = ocultar;
}

const iniciales = (n) =>
  String(n || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

async function cerrarSesion() {
  detenerVivo();
  await api.salir();
  location.replace('/admin');
}

// ---------- Navegación ----------
let renderId = 0;
async function mostrar() {
  const visibles = SECCIONES.filter((s) => s.roles.includes(ctx.rol));
  const id = location.hash.slice(1).split('?')[0];
  const sec = visibles.find((s) => s.id === id) || visibles[0];
  ctx.seccion = sec.id;
  menu(false);
  refs.mas.classList.toggle('is-activo', !(PRINCIPALES[ctx.rol] || []).includes(sec.id));
  document.querySelectorAll('.lateral__nav .nav-item, .tabbar__item[data-seccion]').forEach((a) => {
    if (a.dataset.seccion === sec.id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  refs.titulo.textContent = tituloDe(sec);
  tituloLimpio = `${tituloDe(sec)} · Panel Spazio`;
  document.title = sinLeer ? `(${sinLeer}) ${tituloLimpio}` : tituloLimpio;
  vaciar(refs.accion);
  const mio = ++renderId;
  vaciar(refs.contenido).append(cargando());
  try {
    const mod = await sec.carga();
    if (mio !== renderId) return;
    ctx.recargar = async () => {
      if (mio !== renderId) return;
      await mod.render(refs.contenido, ctx, { accion: refs.accion, silencioso: true });
      revisarNuevas(); // mantiene al día el contador de pendientes
    };
    await mod.render(refs.contenido, ctx, { accion: refs.accion });
  } catch (err) {
    console.error(err);
    if (mio !== renderId) return;
    vaciar(refs.contenido).append(
      el('div', { class: 'vacio' }, el('p', {}, err.message || 'No pudimos cargar esta sección.'), boton('Reintentar', { onclick: mostrar }))
    );
  }
}

async function cargarBase() {
  const gestiona = ctx.rol === 'admin' || ctx.rol === 'reception';
  const [servicios, categorias, profesionales, proServicios, horario] = await Promise.all([
    api.servicios(),
    api.categorias(),
    api.profesionales(),
    gestiona ? api.serviciosDe() : [],
    api.horarioSalon(),
  ]);
  Object.assign(ctx, { servicios, categorias, profesionales, proServicios, horarioSalon: horario });
}
ctx.recargarBase = cargarBase;

// ---------- Reservas nuevas en vivo ----------
let conocidas = null; // ids de reservas pendientes ya vistas
let quitarCanal = null;
let sondeo = null;
let tituloLimpio = '';
let sinLeer = 0;
let parpadeo = null;

// En otra pestaña el título alterna para que se note la reserva nueva.
function parpadearTitulo() {
  window.clearInterval(parpadeo);
  let alterno = false;
  const pintar = () => {
    document.title = alterno ? 'Nueva reserva · Spazio' : `(${sinLeer}) ${tituloLimpio}`;
    alterno = !alterno;
  };
  pintar();
  if (document.hidden) parpadeo = window.setInterval(pintar, 1000);
}

async function abrirReserva(cita) {
  if (!cita) {
    location.hash = '#reservas';
    return;
  }
  const { abrirCita } = await import('./cita.js');
  abrirCita(cita, ctx);
}

function marcarPendientes(n) {
  document.querySelectorAll('[data-pendientes]').forEach((cuenta) => {
    cuenta.textContent = String(n);
    cuenta.hidden = n === 0;
  });
}

async function revisarNuevas({ avisar = true } = {}) {
  if (ctx.rol === 'professional') return;
  const desde = inicioDia(sumarDias(hoyYmd(), -1));
  const hasta = inicioDia(sumarDias(hoyYmd(), 90));
  let filas;
  try {
    filas = await api.agenda(desde, hasta);
  } catch {
    refs?.vivo.classList.add('is-caido');
    return;
  }
  const pendientes = filas.filter((c) => c.status === 'pending' && new Date(c.ends_at) > new Date());
  marcarPendientes(pendientes.length);
  const nuevas = conocidas ? pendientes.filter((c) => !conocidas.has(c.id) && c.source === 'web') : [];
  conocidas = new Set(pendientes.map((c) => c.id));
  if (!avisar || nuevas.length === 0) return false;

  sinLeer += nuevas.length;
  parpadearTitulo();
  alertaReserva(nuevas, abrirReserva);
  if (document.hidden) avisoSistema(nuevas);
  return true;
}

let espera = null;
function alCambiarCitas() {
  // Agrupa varios cambios seguidos en una sola recarga
  window.clearTimeout(espera);
  espera = window.setTimeout(async () => {
    if (['resumen', 'agenda', 'reservas'].includes(ctx.seccion)) ctx.recargar();
    else revisarNuevas();
  }, 600);
}

function iniciarVivo() {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      sinLeer = 0;
      window.clearInterval(parpadeo);
      document.title = tituloLimpio;
    }
  });
  // El sonido queda habilitado con el primer toque o tecla (regla de los navegadores).
  const habilitar = () => {
    if (!alarma.sonidoListo()) alarma.desbloquearSonido();
  };
  const soltar = () => {
    if (!tocando) return;
    tocando = false;
    setTimeout(pintarSonido, 0); // después de que el botón tocado reciba su clic
  };
  document.addEventListener('pointerdown', () => (tocando = true), true);
  document.addEventListener('click', soltar, true);
  document.addEventListener('pointercancel', soltar, true);
  document.addEventListener('pointerup', () => setTimeout(soltar, 350), true); // arrastres sin clic
  document.addEventListener('pointerdown', habilitar, true);
  document.addEventListener('keydown', habilitar, true);
  alarma.alCambiarSonido(pintarSonido);
  alarma.registrarServiceWorker();
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.tipo === 'ir' && /^#[a-z]+$/.test(e.data.hash || '')) location.hash = e.data.hash;
  });
  if (alarma.preferencias().pantalla) alarma.mantenerPantalla(true);
  pintarSonido();

  revisarNuevas({ avisar: false });
  try {
    quitarCanal = api.escucharCitas(alCambiarCitas);
  } catch {
    quitarCanal = null;
  }
  // Respaldo por si la conexión en vivo se corta
  sondeo = window.setInterval(async () => {
    const hubo = await revisarNuevas();
    refs?.vivo.classList.remove('is-caido');
    if (hubo && ['resumen', 'agenda', 'reservas'].includes(ctx.seccion)) ctx.recargar();
  }, 45000);
}

function detenerVivo() {
  alarma.detenerAlarma();
  quitarCanal?.();
  window.clearInterval(sondeo);
}

// ---------- Arranque ----------
async function arrancar() {
  if (!configurado) {
    vaciar(app).append(el('div', { class: 'vacio' }, el('p', {}, 'El sistema de reservas aún no está configurado.')));
    return;
  }
  if (/type=recovery/.test(hashInicial)) {
    const s = await api.sesion();
    if (s) return pantallaIngreso({ modo: 'nueva' });
  }
  const s = await api.sesion();
  if (!s) return pantallaIngreso();

  let p = null;
  try {
    p = await api.perfil(s.user.id);
  } catch {
    /* se trata como sin acceso */
  }
  if (!p || !p.active || !ROLES[p.role]) {
    await api.salir();
    return pantallaIngreso({ mensaje: { tipo: 'error', texto: 'Esta cuenta no tiene acceso al panel. Pide a la administración que te asigne un rol.' } });
  }
  Object.assign(ctx, { rol: p.role, perfil: p, salonId: p.salon_id });
  vaciar(app).append(cargando('Preparando tu panel…'));
  try {
    await cargarBase();
  } catch (err) {
    vaciar(app).append(el('div', { class: 'vacio' }, el('p', {}, err.message), boton('Reintentar', { onclick: arrancar })));
    return;
  }
  app.removeAttribute('aria-busy');
  estructura();
  window.addEventListener('hashchange', mostrar);
  // Celular: el botón flotante se encoge a un círculo al bajar, para no tapar las tarjetas
  const fabMini = () => document.body.classList.toggle('fab-mini', window.scrollY > 60);
  window.addEventListener('scroll', fabMini, { passive: true });
  await mostrar();
  iniciarVivo();
}

supabase?.auth.onAuthStateChange((evento) => {
  if (evento === 'PASSWORD_RECOVERY') pantallaIngreso({ modo: 'nueva' });
  if (evento === 'SIGNED_OUT' && refs) location.replace('/admin');
});

sincronizarLogo();
arrancar();
