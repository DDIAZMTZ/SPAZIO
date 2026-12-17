// Alarma de reservas nuevas: timbre fuerte que se repite hasta que alguien la atiende, vibración en el
// celular, aviso del sistema (también en Android, a través del service worker) y pantalla encendida.
// Las preferencias son de cada equipo: el celular de recepción puede sonar fuerte y el computador suave.
const CLAVE = 'spazio.alarma';
const DEFECTO = { volumen: 'fuerte', repetir: true, pantalla: false };
const VOLUMEN = { fuerte: 1, normal: 0.4, silencio: 0 };
const CADA_MS = 4000; // un timbre cada 4 segundos
const MAXIMO_MS = 90_000; // y como mucho durante minuto y medio
const VIBRACION = [500, 150, 500, 150, 900];

export function preferencias() {
  try {
    const p = { ...DEFECTO, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') };
    if (!(p.volumen in VOLUMEN)) p.volumen = DEFECTO.volumen;
    return p;
  } catch {
    return { ...DEFECTO };
  }
}

export function guardarPreferencias(cambios) {
  const p = { ...preferencias(), ...cambios };
  try {
    localStorage.setItem(CLAVE, JSON.stringify(p));
  } catch {
    /* modo privado: duran mientras la página esté abierta */
  }
  if ('pantalla' in cambios) mantenerPantalla(p.pantalla);
  return p;
}

// ---------- Sonido ----------
// Los navegadores no dejan sonar nada hasta que la persona toca la página una vez: el panel lo
// desbloquea con el primer toque y avisa mientras siga bloqueado.
let audio = null;
const oyentes = new Set();
export const alCambiarSonido = (fn) => (oyentes.add(fn), () => oyentes.delete(fn));
const avisarOyentes = () => oyentes.forEach((fn) => fn(sonidoListo()));

export const sonidoListo = () => audio?.state === 'running';

export function desbloquearSonido() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    audio.onstatechange ??= avisarOyentes;
    // Un sonido mudo de un instante termina de habilitar el audio en iPhone.
    const b = audio.createBuffer(1, 1, 22050);
    const s = audio.createBufferSource();
    s.buffer = b;
    s.connect(audio.destination);
    s.start(0);
    return audio.resume().then(avisarOyentes, avisarOyentes);
  } catch {
    return Promise.resolve();
  }
}

// Un timbre: tres notas agudas subiendo, dos veces. Las frecuencias altas (1,3–2 kHz) son las que mejor
// suenan en el parlante de un celular; la onda cuadrada y el compresor lo hacen sonar fuerte.
function timbre(volumen) {
  if (!audio || audio.state !== 'running' || !volumen) return;
  const t0 = audio.currentTime + 0.02;
  const comp = audio.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 6;
  comp.attack.value = 0.002;
  comp.release.value = 0.2;
  const salida = audio.createGain();
  salida.gain.value = volumen;
  comp.connect(salida).connect(audio.destination);
  const notas = [1318.5, 1661.2, 1975.5];
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    notas.forEach((f, i) => {
      const t = t0 + vuelta * 0.75 + i * 0.17;
      for (const [tipo, nivel, mult] of [['square', 0.32, 1], ['sine', 0.6, 1], ['sine', 0.18, 2]]) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = tipo;
        o.frequency.value = f * mult;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(nivel, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
        o.connect(g).connect(comp);
        o.start(t);
        o.stop(t + 0.34);
      }
    });
  }
}

const vibrar = () => {
  try {
    navigator.vibrate?.(VIBRACION);
  } catch {
    /* sin vibración */
  }
};

let repetidor = null;
let fin = 0;

export function sonarAlarma() {
  const p = preferencias();
  detenerAlarma();
  const volumen = VOLUMEN[p.volumen];
  const una = () => {
    timbre(volumen);
    vibrar();
  };
  una();
  if (!p.repetir) return;
  fin = Date.now() + MAXIMO_MS;
  repetidor = window.setInterval(() => (Date.now() > fin ? detenerAlarma() : una()), CADA_MS);
}

export function detenerAlarma() {
  window.clearInterval(repetidor);
  repetidor = null;
  try {
    navigator.vibrate?.(0);
  } catch {
    /* nada */
  }
}

export const alarmaSonando = () => repetidor !== null;

// Para el botón "Probar alarma": un solo timbre con el volumen elegido.
export async function probarAlarma(volumen = preferencias().volumen) {
  await desbloquearSonido();
  timbre(VOLUMEN[volumen] ?? 1);
  vibrar();
  return sonidoListo();
}

// ---------- Avisos del sistema ----------
let registro = null;
export async function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    registro = await navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin' });
    return registro;
  } catch {
    return null;
  }
}

export const avisosPosibles = () => 'Notification' in window;
export const estadoAvisos = () => (avisosPosibles() ? Notification.permission : 'no');

export async function pedirAvisos() {
  if (!avisosPosibles()) return 'no';
  return Notification.requestPermission();
}

export async function avisoDelSistema(titulo, cuerpo, { tag, icono, url = '/admin#reservas' } = {}) {
  if (estadoAvisos() !== 'granted') return;
  const opciones = { body: cuerpo, icon: icono, badge: icono, tag, renotify: true, requireInteraction: true, vibrate: VIBRACION, data: { url } };
  try {
    const reg = registro || (await navigator.serviceWorker?.getRegistration('/admin'));
    if (reg) return await reg.showNotification(titulo, opciones);
  } catch {
    /* se intenta con el constructor */
  }
  try {
    const n = new Notification(titulo, opciones);
    n.onclick = () => {
      window.focus();
      location.hash = url.split('#')[1] ? `#${url.split('#')[1]}` : '#reservas';
      n.close();
    };
  } catch {
    /* Android sin service worker: solo suena y se ve en el panel */
  }
}

// ---------- Pantalla encendida ----------
// Para el celular o la tablet de recepción: con el panel abierto, la pantalla no se apaga y la alarma suena.
let bloqueo = null;
export const pantallaPosible = () => 'wakeLock' in navigator;

export async function mantenerPantalla(activa = preferencias().pantalla) {
  if (!pantallaPosible()) return false;
  try {
    if (activa && !document.hidden && !bloqueo) {
      bloqueo = await navigator.wakeLock.request('screen');
      bloqueo.addEventListener('release', () => (bloqueo = null));
    } else if (!activa && bloqueo) {
      await bloqueo.release();
      bloqueo = null;
    }
  } catch {
    bloqueo = null;
  }
  return Boolean(bloqueo);
}
// Al volver a la pestaña el navegador suelta el bloqueo: se vuelve a pedir.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && preferencias().pantalla) mantenerPantalla(true);
});

// ---------- Instalar como app ----------
let instalar = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  instalar = e;
});
export const instalable = () => Boolean(instalar);
export const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export async function instalarApp() {
  if (!instalar) return false;
  instalar.prompt();
  const { outcome } = await instalar.userChoice;
  instalar = null;
  return outcome === 'accepted';
}
