// Panel de Spazio (/admin): ingreso del personal, navegación, avisos en vivo de reservas nuevas.
import { supabase, configurado, hashInicial } from '../lib/supabase.js';
import * as api from './api.js';
import { el, vaciar, mostrarAviso, icono, I, toast, boton, cargando } from './ui.js';
import { hora, fechaLarga, ymdDe, hoyYmd, sumarDias, inicioDia } from '../lib/format.js';
import * as v from '../lib/validate.js';
import { logoSrc, sincronizarLogo } from '../lib/marca.js';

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
      el('div', { class: 'campo' }, el('label', { for: 'l-clave' }, 'Contraseña'), clave),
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
      el('div', { class: 'campo' }, el('label', { for: 'n-clave' }, 'Nueva contraseña'), clave, el('span', { class: 'ayuda' }, 'Mínimo 8 caracteres.')),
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
  const campana = boton('', { clase: 'icon-btn', ico: I.campana, titulo: 'Activar avisos del navegador', onclick: pedirPermisoAvisos });
  if (!('Notification' in window) || Notification.permission !== 'default') campana.hidden = true;
  const menuBtn = boton('', { clase: 'icon-btn menu-panel', ico: I.menu, titulo: 'Menú', onclick: () => document.body.classList.toggle('nav-abierta') });
  const titulo = el('h1', { class: 'barra__titulo' });
  const accion = el('div', { class: 'barra__accion' });
  const contenido = el('main', { class: 'contenido', id: 'contenido', tabindex: '-1' });

  vaciar(app).append(
    el(
      'div',
      { class: 'panel-app' },
      el(
        'aside',
        { class: 'lateral' },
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
      el('div', { class: 'velo', onclick: () => document.body.classList.remove('nav-abierta') }),
      el('div', { class: 'principal' }, el('header', { class: 'barra' }, menuBtn, titulo, el('div', { class: 'barra__der' }, vivo, campana, accion)), contenido)
    )
  );
  refs = { titulo, accion, contenido, vivo, campana };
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
  document.body.classList.remove('nav-abierta');
  document.querySelectorAll('.lateral__nav .nav-item').forEach((a) => {
    if (a.dataset.seccion === sec.id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  refs.titulo.textContent = tituloDe(sec);
  document.title = `${tituloDe(sec)} · Panel Spazio`;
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
let audio = null;
let tituloBase = '';
let sinLeer = 0;

function sonar() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    [[880, 0], [1318.5, 0.16]].forEach(([f, d]) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.5);
      o.connect(g).connect(audio.destination);
      o.start(t + d);
      o.stop(t + d + 0.55);
    });
  } catch {
    /* sin sonido */
  }
}

async function pedirPermisoAvisos() {
  if (!('Notification' in window)) return;
  const r = await Notification.requestPermission();
  refs.campana.hidden = r !== 'default';
  toast(r === 'granted' ? 'Listo: te avisaremos aunque estés en otra pestaña.' : 'Los avisos del navegador quedaron desactivados.', r === 'granted' ? 'ok' : 'info');
}

function marcarPendientes(n) {
  const cuenta = document.querySelector('[data-pendientes]');
  if (cuenta) {
    cuenta.textContent = String(n);
    cuenta.hidden = n === 0;
  }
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

  sonar();
  sinLeer += nuevas.length;
  document.title = `(${sinLeer}) ${tituloBase || document.title}`;
  for (const c of nuevas) {
    const texto = `Nueva reserva: ${c.customer_name} · ${c.service_name}, ${fechaLarga(ymdDe(c.starts_at))} a las ${hora(c.starts_at)}`;
    toast(texto, 'nueva', {
      accion: 'Ver',
      duracion: 12000,
      alHacer: async () => {
        const { abrirCita } = await import('./cita.js');
        abrirCita(c, ctx);
      },
    });
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      const n = new Notification('Nueva reserva en Spazio', { body: texto.replace('Nueva reserva: ', ''), icon: logoSrc(), tag: c.id });
      n.onclick = () => {
        window.focus();
        location.hash = '#reservas';
        n.close();
      };
    }
  }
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
  tituloBase = document.title;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      sinLeer = 0;
      document.title = document.title.replace(/^\(\d+\)\s*/, '');
    }
  });
  // Desbloquea el audio con la primera interacción
  document.addEventListener('pointerdown', () => {
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
    } catch {
      /* nada */
    }
  }, { once: true });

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
  await mostrar();
  iniciarVivo();
}

supabase?.auth.onAuthStateChange((evento) => {
  if (evento === 'PASSWORD_RECOVERY') pantallaIngreso({ modo: 'nueva' });
  if (evento === 'SIGNED_OUT' && refs) location.replace('/admin');
});

sincronizarLogo();
arrancar();
