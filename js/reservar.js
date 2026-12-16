// /reservar: puerta de entrada al sistema. Ingresar, crear cuenta y recuperar contraseña.
import { supabase, configurado, hashInicial } from './lib/supabase.js';
import { mostrarAviso } from './lib/dom.js';
import { inicioPorRol, miPerfil, salir } from './lib/guard.js';
import * as v from './lib/validate.js';

const panel = document.getElementById('panel-acceso');
const estados = panel ? panel.querySelectorAll('[data-estado]') : [];
const aviso = panel?.querySelector('[data-aviso]');
const forms = {
  ingresar: document.getElementById('form-ingresar'),
  registro: document.getElementById('form-registro'),
  recuperar: document.getElementById('form-recuperar'),
  nuevaClave: document.getElementById('form-nueva-clave'),
};
const tabs = {
  ingresar: document.getElementById('tab-ingresar'),
  registro: document.getElementById('tab-registro'),
};

const params = new URLSearchParams(location.search);
const categoria = params.get('categoria');
const volvioDeCorreo = /access_token=/.test(hashInicial);
const esRecuperacion = /type=recovery/.test(hashInicial) || params.has('recuperar');

function verEstado(nombre) {
  estados.forEach((e) => {
    e.hidden = e.getAttribute('data-estado') !== nombre;
  });
}

function verForm(nombre) {
  Object.entries(forms).forEach(([k, f]) => {
    if (f) f.hidden = k !== nombre;
  });
  const enTabs = nombre === 'ingresar' || nombre === 'registro';
  panel.querySelector('.tabs').hidden = !enTabs;
  if (enTabs) {
    tabs.ingresar.setAttribute('aria-selected', String(nombre === 'ingresar'));
    tabs.registro.setAttribute('aria-selected', String(nombre === 'registro'));
  }
  mostrarAviso(aviso, 'info', '');
}

function destino(role) {
  const base = inicioPorRol(role);
  return role === 'client' && categoria ? `${base}?categoria=${encodeURIComponent(categoria)}` : base;
}

async function irASuPantalla() {
  const me = await miPerfil();
  if (me) location.assign(destino(me.role));
  else mostrarAviso(aviso, 'error', 'No pudimos cargar tu cuenta. Inténtalo de nuevo.');
}

function ocupado(form, si) {
  const btn = form.querySelector('button[type="submit"]');
  if (!btn) return;
  btn.disabled = si;
  if (si) {
    btn.dataset.texto = btn.textContent;
    btn.textContent = 'Un momento…';
  } else if (btn.dataset.texto) {
    btn.textContent = btn.dataset.texto;
  }
}

function mensajeAuth(error) {
  const msg = String(error?.message || '').toLowerCase();
  if (error?.status === 429 || msg.includes('rate limit')) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
  if (msg.includes('email not confirmed')) return 'Confirma tu correo antes de ingresar. Revisa tu bandeja de entrada.';
  if (msg.includes('invalid login')) return 'Correo o contraseña incorrectos.';
  if (msg.includes('pwned') || msg.includes('weak')) return 'Esa contraseña no es segura. Usa una diferente.';
  return 'No pudimos completar la operación. Inténtalo de nuevo.';
}

async function iniciar() {
  if (!configurado || !panel) return; // Fase 1: se queda el bloque de WhatsApp

  verEstado('formularios');
  verForm(esRecuperacion ? 'nuevaClave' : 'ingresar');

  tabs.ingresar.addEventListener('click', () => verForm('ingresar'));
  tabs.registro.addEventListener('click', () => verForm('registro'));
  panel.querySelectorAll('[data-ir]').forEach((b) =>
    b.addEventListener('click', () => verForm(b.getAttribute('data-ir')))
  );
  panel.querySelector('[data-salir]')?.addEventListener('click', salir);

  supabase.auth.onAuthStateChange((evento) => {
    if (evento === 'PASSWORD_RECOVERY') {
      verEstado('formularios');
      verForm('nuevaClave');
    }
  });

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session && !esRecuperacion) {
    if (volvioDeCorreo) return irASuPantalla(); // llegó desde el enlace de confirmación
    const me = await miPerfil();
    if (me) {
      verEstado('sesion');
      panel.querySelector('[data-nombre]').textContent = me.full_name.split(' ')[0];
      panel.querySelector('[data-ir-cuenta]').href = destino(me.role);
    }
  }
}

forms.ingresar?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const correo = v.email(f.email.value);
  const okCorreo = v.marcar(f.email, Boolean(correo));
  const okClave = v.marcar(f.password, f.password.value.length > 0);
  if (!okCorreo || !okClave) return mostrarAviso(aviso, 'error', 'Revisa tu correo y contraseña.');

  ocupado(f, true);
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: f.password.value });
  ocupado(f, false);
  if (error) return mostrarAviso(aviso, 'error', mensajeAuth(error));
  await irASuPantalla();
});

forms.registro?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const datos = {
    nombre: v.nombre(f.full_name.value),
    telefono: v.telefono(f.phone.value),
    correo: v.email(f.email.value),
    clave: v.clave(f.password.value),
  };
  const ok = [
    v.marcar(f.full_name, Boolean(datos.nombre)),
    v.marcar(f.phone, Boolean(datos.telefono)),
    v.marcar(f.email, Boolean(datos.correo)),
    v.marcar(f.password, Boolean(datos.clave)),
  ].every(Boolean);
  if (!ok) return mostrarAviso(aviso, 'error', 'Revisa los campos marcados. La contraseña debe tener al menos 8 caracteres.');
  if (!f.privacy.checked) return mostrarAviso(aviso, 'error', 'Para crear tu cuenta debes aceptar la política de tratamiento de datos.');

  ocupado(f, true);
  const { data, error } = await supabase.auth.signUp({
    email: datos.correo,
    password: datos.clave,
    options: {
      emailRedirectTo: `${location.origin}/reservar`,
      data: {
        full_name: datos.nombre,
        phone: datos.telefono,
        whatsapp_opt_in: f.whatsapp_opt_in.checked,
        privacy_accepted: true,
      },
    },
  });
  ocupado(f, false);
  if (error) return mostrarAviso(aviso, 'error', mensajeAuth(error));
  if (data.session) return irASuPantalla(); // confirmación por correo desactivada
  f.reset();
  mostrarAviso(aviso, 'ok', 'Listo. Te enviamos un correo para confirmar tu cuenta; ábrelo desde este mismo celular o computador.');
});

forms.recuperar?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const correo = v.email(f.email.value);
  if (!v.marcar(f.email, Boolean(correo))) return mostrarAviso(aviso, 'error', 'Escribe un correo válido.');
  ocupado(f, true);
  await supabase.auth.resetPasswordForEmail(correo, { redirectTo: `${location.origin}/reservar?recuperar=1` });
  ocupado(f, false);
  // Mismo mensaje exista o no la cuenta, para no revelar qué correos están registrados.
  mostrarAviso(aviso, 'ok', 'Si el correo está registrado, te llegará un enlace para crear una contraseña nueva.');
});

forms.nuevaClave?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const nueva = v.clave(f.password.value);
  if (!v.marcar(f.password, Boolean(nueva))) return mostrarAviso(aviso, 'error', 'La contraseña debe tener al menos 8 caracteres.');
  ocupado(f, true);
  const { error } = await supabase.auth.updateUser({ password: nueva });
  ocupado(f, false);
  if (error) return mostrarAviso(aviso, 'error', mensajeAuth(error));
  history.replaceState(null, '', '/reservar');
  await irASuPantalla();
});

iniciar();
