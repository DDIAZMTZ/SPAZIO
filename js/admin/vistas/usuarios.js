// Usuarios del panel: crear cuentas del equipo, cambiar rol, vincular profesional, desactivar y asignar contraseña.
// Solo administración. La base de datos y la Edge Function vuelven a comprobar el rol.
import * as api from '../api.js';
import { el, vaciar, icono, I, boton, vacio, ventana, campo, mostrarAviso, trabajando, toast } from '../ui.js';
import { fechaLarga, ymdDe, hora } from '../../lib/format.js';
import * as v from '../../lib/validate.js';

const ROLES = {
  admin: { nombre: 'Administración', hace: 'Todo el panel: servicios, precios, horarios, equipo, usuarios, reportes y auditoría.' },
  reception: { nombre: 'Recepción', hace: 'Agenda, reservas y clientes. Crea y mueve citas y bloquea horarios. No ve precios, usuarios ni configuración.' },
  professional: { nombre: 'Profesional', hace: 'Solo su agenda y sus citas. Marca atendida o no asistió, ajusta su horario y bloquea su tiempo.' },
};

// Contraseña aleatoria legible (sin 0/O, 1/l/I)
function generarClave() {
  const letras = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const n = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(n, (x) => letras[x % letras.length]).join('');
}

function selectorRol(actual) {
  return el(
    'select',
    {},
    Object.entries(ROLES).map(([id, r]) => el('option', { value: id, selected: id === actual }, r.nombre))
  );
}

// Fichas de profesional disponibles: las libres más la que ya tenga esta persona
function selectorFicha(ctx, usuarioId, actual) {
  const libres = ctx.profesionales.filter((p) => !p.profile_id || p.profile_id === usuarioId);
  return el(
    'select',
    {},
    el('option', { value: '' }, 'Sin vincular'),
    libres.map((p) => el('option', { value: p.id, selected: p.id === actual }, `${p.full_name}${p.active ? '' : ' (inactiva)'}`))
  );
}

function campoClave(input) {
  const ver = boton('Mostrar', { clase: 'btn btn--sm btn--borde', onclick: () => {
    const oculto = input.type === 'password';
    input.type = oculto ? 'text' : 'password';
    ver.textContent = oculto ? 'Ocultar' : 'Mostrar';
  } });
  const generar = boton('Generar', { clase: 'btn btn--sm btn--borde', onclick: () => {
    input.value = generarClave();
    input.type = 'text';
    ver.textContent = 'Ocultar';
    input.dispatchEvent(new Event('input'));
  } });
  return el('div', { class: 'clave-grupo' }, input, generar, ver);
}

function enlazarAyudaRol(rolSel, ayuda, filaFicha) {
  const sync = () => {
    ayuda.textContent = ROLES[rolSel.value].hace;
    filaFicha.hidden = rolSel.value !== 'professional';
  };
  rolSel.addEventListener('change', sync);
  sync();
}

function crear(ctx) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const nombre = el('input', { type: 'text', maxlength: '120', autocomplete: 'off' });
  const correo = el('input', { type: 'email', maxlength: '160', autocomplete: 'off' });
  const clave = el('input', { type: 'password', maxlength: '72', autocomplete: 'new-password' });
  const rol = selectorRol('reception');
  const ficha = selectorFicha(ctx, null, '');
  const ayudaRol = el('p', { class: 'ayuda' });
  const filaFicha = campo('Ficha de profesional', ficha, 'Su agenda y su horario salen de esta ficha (se crea en Equipo).');
  enlazarAyudaRol(rol, ayudaRol, filaFicha);
  const guardar = boton('Crear usuario', { clase: 'btn' });
  const vent = ventana({
    titulo: 'Crear usuario',
    subtitulo: 'La persona entra al panel con este correo y esta contraseña.',
    contenido: [
      aviso,
      el(
        'div',
        { class: 'form' },
        campo('Nombre completo', nombre),
        campo('Correo', correo),
        el('div', { class: 'campo' }, el('label', { for: 'u-clave' }, 'Contraseña'), (clave.id = 'u-clave', campoClave(clave)), el('span', { class: 'ayuda' }, 'Mínimo 8 caracteres. Compártela por un medio privado.')),
        campo('Rol', rol),
        ayudaRol,
        filaFicha
      ),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });
  vent.dialog.addEventListener('input', () => mostrarAviso(aviso, 'error', ''));
  nombre.focus();
  guardar.addEventListener('click', () => {
    const n = v.nombre(nombre.value);
    const c = v.email(correo.value);
    const k = v.clave(clave.value);
    if (!v.marcar(nombre, Boolean(n))) return mostrarAviso(aviso, 'error', 'Escribe el nombre completo.');
    if (!v.marcar(correo, Boolean(c))) return mostrarAviso(aviso, 'error', 'Escribe un correo válido.');
    if (!v.marcar(clave, Boolean(k))) return mostrarAviso(aviso, 'error', 'La contraseña debe tener entre 8 y 72 caracteres.');
    return trabajando(guardar, async () => {
      try {
        await api.crearUsuario({ email: c, password: k, nombre: n, rol: rol.value, profesionalId: rol.value === 'professional' ? ficha.value : null });
        await ctx.recargarBase();
        vent.poner([
          el('p', { class: 'aviso aviso--ok' }, `Listo: ${n} ya puede entrar al panel como ${ROLES[rol.value].nombre}.`),
          el(
            'dl',
            { class: 'credenciales' },
            el('dt', {}, 'Dirección'), el('dd', {}, `${location.origin}/admin`),
            el('dt', {}, 'Correo'), el('dd', {}, c),
            el('dt', {}, 'Contraseña'), el('dd', {}, k)
          ),
          el('p', { class: 'ayuda' }, 'Copia estos datos ahora: la contraseña no se vuelve a mostrar.'),
        ]);
        vent.acciones([boton('Listo', { clase: 'btn', onclick: () => vent.cerrar() })]);
        ctx.recargar();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
}

function editar(u, ctx) {
  const yo = u.id === ctx.perfil.id;
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const nombre = el('input', { type: 'text', maxlength: '120', value: u.full_name });
  const rol = selectorRol(u.role);
  rol.disabled = yo;
  const ficha = selectorFicha(ctx, u.id, u.professional_id || '');
  const activo = el('input', { type: 'checkbox', checked: u.active, disabled: yo });
  const ayudaRol = el('p', { class: 'ayuda' });
  const filaFicha = campo('Ficha de profesional', ficha, 'Su agenda y su horario salen de esta ficha.');
  enlazarAyudaRol(rol, ayudaRol, filaFicha);
  const guardar = boton('Guardar cambios', { clase: 'btn' });
  const vent = ventana({
    titulo: 'Editar usuario',
    subtitulo: u.email,
    contenido: [
      aviso,
      el(
        'div',
        { class: 'form' },
        campo('Nombre completo', nombre),
        campo('Rol', rol),
        ayudaRol,
        filaFicha,
        el('label', { class: 'check' }, activo, el('span', {}, 'Cuenta activa. Si la desactivas, la persona ya no puede entrar al panel.')),
        yo ? el('p', { class: 'ayuda' }, 'Es tu propia cuenta: no puedes quitarte el rol de administración ni desactivarla.') : null
      ),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });
  vent.dialog.addEventListener('input', () => mostrarAviso(aviso, 'error', ''));
  guardar.addEventListener('click', () => {
    const n = v.nombre(nombre.value);
    if (!v.marcar(nombre, Boolean(n))) return mostrarAviso(aviso, 'error', 'Escribe el nombre completo.');
    return trabajando(guardar, async () => {
      try {
        await api.editarUsuario({ id: u.id, nombre: n, rol: rol.value, activo: activo.checked, profesionalId: rol.value === 'professional' ? ficha.value : null });
        await ctx.recargarBase();
        vent.cerrar();
        toast('Usuario actualizado.');
        ctx.recargar();
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
}

function nuevaClave(u) {
  const aviso = el('div', { class: 'aviso', hidden: true, role: 'alert' });
  const clave = el('input', { type: 'password', maxlength: '72', autocomplete: 'new-password', id: 'u-clave2' });
  const guardar = boton('Guardar contraseña', { clase: 'btn' });
  const vent = ventana({
    titulo: 'Asignar contraseña',
    subtitulo: `${u.full_name} · ${u.email}`,
    ancho: 'sm',
    contenido: [
      aviso,
      el('div', { class: 'form' }, el('div', { class: 'campo' }, el('label', { for: 'u-clave2' }, 'Nueva contraseña'), campoClave(clave), el('span', { class: 'ayuda' }, 'La contraseña anterior deja de funcionar.'))),
    ],
    acciones: [boton('Volver', { clase: 'btn btn--borde', onclick: () => vent.cerrar() }), guardar],
  });
  vent.dialog.addEventListener('input', () => mostrarAviso(aviso, 'error', ''));
  guardar.addEventListener('click', () => {
    const k = v.clave(clave.value);
    if (!v.marcar(clave, Boolean(k))) return mostrarAviso(aviso, 'error', 'La contraseña debe tener entre 8 y 72 caracteres.');
    return trabajando(guardar, async () => {
      try {
        await api.cambiarClave(u.id, k);
        vent.poner([
          el('p', { class: 'aviso aviso--ok' }, 'Contraseña actualizada.'),
          el('dl', { class: 'credenciales' }, el('dt', {}, 'Correo'), el('dd', {}, u.email), el('dt', {}, 'Contraseña'), el('dd', {}, k)),
        ]);
        vent.acciones([boton('Listo', { clase: 'btn', onclick: () => vent.cerrar() })]);
      } catch (err) {
        mostrarAviso(aviso, 'error', err.message);
      }
    });
  });
}

export async function render(raiz, ctx, { accion, silencioso } = {}) {
  const lista = await api.usuarios();
  if (!silencioso) accion.append(boton('Crear usuario', { clase: 'btn btn--sm', ico: I.mas, onclick: () => crear(ctx) }));

  const roles = el(
    'div',
    { class: 'roles-panel' },
    Object.entries(ROLES).map(([id, r]) =>
      el('div', { class: 'rol-panel' }, el('p', { class: 'rol-panel__nombre' }, r.nombre, el('span', { class: 'cuenta' }, String(lista.filter((u) => u.role === id && u.active).length))), el('p', { class: 'sub' }, r.hace))
    )
  );

  let tabla;
  if (!lista.length) {
    tabla = vacio('Aún no hay usuarios del equipo.');
  } else {
    const cuerpo = el('tbody');
    for (const u of lista) {
      const ficha = ctx.profesionales.find((p) => p.id === u.professional_id);
      cuerpo.append(
        el(
          'tr',
          { class: u.active ? '' : 'is-inactivo' },
          el('td', { 'data-etq': 'Usuario' }, el('strong', {}, u.full_name, u.id === ctx.perfil.id ? ' (tú)' : ''), el('span', { class: 'sub' }, u.email)),
          el('td', { 'data-etq': 'Rol' }, el('span', { class: `rol-chip rol-chip--${u.role}` }, ROLES[u.role]?.nombre || u.role)),
          el('td', { 'data-etq': 'Ficha' }, u.role === 'professional' ? (ficha ? ficha.full_name : el('span', { class: 'sub sub--alerta' }, 'Sin vincular')) : '—'),
          el('td', { 'data-etq': 'Último ingreso' }, u.last_sign_in_at ? `${fechaLarga(ymdDe(u.last_sign_in_at))}, ${hora(u.last_sign_in_at)}` : 'Nunca'),
          el('td', { 'data-etq': 'Estado' }, el('span', { class: `badge ${u.active ? 'badge--confirmed' : 'badge--cancelled'}` }, u.active ? 'Activa' : 'Desactivada')),
          el(
            'td',
            { class: 'tabla__acciones' },
            boton('', { clase: 'icon-btn', ico: I.llave, titulo: 'Asignar contraseña', onclick: () => nuevaClave(u) }),
            boton('Editar', { clase: 'btn btn--sm btn--borde', ico: I.editar, onclick: () => editar(u, ctx) })
          )
        )
      );
    }
    tabla = el(
      'div',
      { class: 'tabla-cont' },
      el('table', { class: 'tabla' }, el('thead', {}, el('tr', {}, ['Usuario', 'Rol', 'Ficha', 'Último ingreso', 'Estado', ''].map((t) => el('th', { scope: 'col' }, t)))), cuerpo)
    );
  }
  vaciar(raiz).append(roles, el('section', { class: 'tarjeta' }, tabla));
}
