// Informes en Excel con la marca de Spazio: diario, semanal, quincenal, mensual y el comparativo de
// todos los meses (ingresos que suben o bajan, en porcentaje y con gráficos). Se calculan en el
// navegador con las citas del salón; los ingresos usan las mismas reglas que la sección Ingresos.
import * as api from './api.js';
import { Libro, refHoja, ref, serialFecha } from './xlsx.js';
import { hoyYmd, sumarDias, inicioDia, ymdDe, diaSemana, fechaLarga, ESTADOS } from '../lib/format.js';
import { logoSrc } from '../lib/marca.js';

// ---------- Marca ----------
const C = {
  vino: '5C0406',
  profundo: '2B0A0B',
  medio: '6E1A1C',
  marron: '6B4A46',
  dorado: 'C9A27E',
  arena: 'EBD9CF',
  crema: 'F8F0EA',
  zebra: 'FCF8F5',
  blanco: 'FFFFFF',
  verde: '1E7B4B',
  rojo: 'B3261E',
};
const F = {
  pesos: '"$" #,##0',
  num: '#,##0',
  pct: '0.0%',
  variacion: '[Color10]"▲ "0.0%;[Red]"▼ "0.0%;"Igual"',
  difPesos: '[Color10]"▲ $ "#,##0;[Red]"▼ $ "#,##0;"Igual"',
  fecha: '[$-240A]ddd d mmm yyyy',
  hora: '[$-240A]h:mm AM/PM',
  horas: '0.0 "h"',
};
const borde = { abajo: C.arena };
const E = {
  banda: { relleno: C.vino },
  titulo: { fuente: { nombre: 'Georgia', tam: 22, negrita: true, color: C.blanco }, relleno: C.vino, alin: { v: 'bottom', sangria: 1 } },
  subtitulo: { fuente: { tam: 12, negrita: true, color: C.dorado }, relleno: C.vino, alin: { v: 'center', sangria: 1 } },
  meta: { fuente: { tam: 9, color: C.arena }, relleno: C.vino, alin: { v: 'top', sangria: 1 } },
  seccion: { fuente: { nombre: 'Georgia', tam: 14, negrita: true, color: C.vino }, borde: { abajo: { color: C.dorado, grueso: true } }, alin: { v: 'bottom' } },
  th: { fuente: { negrita: true, tam: 10, color: C.blanco }, relleno: C.profundo, alin: { h: 'center', v: 'center', ajustar: true } },
  thIzq: { fuente: { negrita: true, tam: 10, color: C.blanco }, relleno: C.profundo, alin: { h: 'left', v: 'center', sangria: 1 } },
  nota: { fuente: { cursiva: true, tam: 9, color: C.marron }, alin: { v: 'top', ajustar: true } },
  frase: { fuente: { tam: 11, color: C.profundo }, alin: { v: 'center', ajustar: true, sangria: 1 }, borde: { izq: { color: C.dorado, grueso: true } }, relleno: C.crema },
  vacio: { fuente: { cursiva: true, tam: 10, color: C.marron }, alin: { h: 'center', v: 'center' }, relleno: C.zebra },
};
// Celda de tabla: zebra, formato y alineación
function td(i, formato, { negrita = false, izq = false, color } = {}) {
  return {
    fuente: { tam: 10, negrita, color: color || C.profundo },
    relleno: i % 2 ? C.zebra : C.blanco,
    borde,
    formato,
    alin: { h: izq ? 'left' : formato ? 'right' : 'left', v: 'center', sangria: izq || !formato ? 1 : 0 },
  };
}
function tdTotal(formato, izq = false) {
  return {
    fuente: { tam: 10, negrita: true, color: C.profundo },
    relleno: C.arena,
    borde: { arriba: { color: C.vino, grueso: true }, abajo: C.arena },
    formato,
    alin: { h: izq ? 'left' : 'right', v: 'center', sangria: izq ? 1 : 0 },
  };
}

// ---------- Fechas ----------
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const finDeMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const pad = (n) => String(n).padStart(2, '0');
const ymd = (a, m, d) => `${a}-${pad(m)}-${pad(d)}`;
const partes = (f) => f.split('-').map(Number);
const diaYMes = (f) => {
  const [, m, d] = partes(f);
  return `${d} de ${MESES[m - 1]}`;
};
const fechaCompleta = (f) => `${diaYMes(f)} de ${partes(f)[0]}`;
const mesNombre = (a, m) => `${MESES[m - 1]} de ${a}`;
const mesCortoAnio = (a, m) => `${MESES[m - 1].slice(0, 3)} ${a}`;
const lunesDe = (f) => sumarDias(f, -((diaSemana(f) + 6) % 7));
function dias(desde, hasta) {
  const r = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) r.push(d);
  return r;
}
// Hora del día en Bogotá (UTC-5, sin horario de verano) como fracción de día para Excel
const MS_BOGOTA = 5 * 3600e3;
function horaFraccion(iso) {
  const t = new Date(Date.parse(iso) - MS_BOGOTA);
  return (t.getUTCHours() * 60 + t.getUTCMinutes()) / 1440;
}
const horaDe = (iso) => new Date(Date.parse(iso) - MS_BOGOTA).getUTCHours();
const ahoraTexto = () =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date());

// ---------- Periodos ----------
// tipo: diario | semanal | quincenal | mensual. ref: fecha 'AAAA-MM-DD' dentro del periodo.
export function periodo(tipo, f = hoyYmd()) {
  const [a, m, d] = partes(f);
  if (tipo === 'diario') {
    return {
      tipo,
      nombre: 'Informe diario',
      desde: f,
      hasta: f,
      texto: `${fechaLarga(f)} de ${a}`.replace(/^./, (x) => x.toUpperCase()),
      anterior: { desde: sumarDias(f, -7), hasta: sumarDias(f, -7), texto: 'el mismo día de la semana pasada', corto: 'Semana pasada' },
      archivo: `diario-${f}`,
    };
  }
  if (tipo === 'semanal') {
    const lunes = lunesDe(f);
    const domingo = sumarDias(lunes, 6);
    return {
      tipo,
      nombre: 'Informe semanal',
      desde: lunes,
      hasta: domingo,
      texto: `Semana del lunes ${diaYMes(lunes)} al domingo ${fechaCompleta(domingo)}`,
      anterior: { desde: sumarDias(lunes, -7), hasta: sumarDias(lunes, -1), texto: 'la semana anterior', corto: 'Semana anterior' },
      archivo: `semanal-${lunes}-al-${domingo}`,
    };
  }
  if (tipo === 'quincenal') {
    const primera = d <= 15;
    const desde = ymd(a, m, primera ? 1 : 16);
    const hasta = ymd(a, m, primera ? 15 : finDeMes(a, m));
    const [pa, pm] = m === 1 ? [a - 1, 12] : [a, m - 1];
    const anterior = primera ? { desde: ymd(pa, pm, 16), hasta: ymd(pa, pm, finDeMes(pa, pm)) } : { desde: ymd(a, m, 1), hasta: ymd(a, m, 15) };
    return {
      tipo,
      nombre: 'Informe quincenal',
      desde,
      hasta,
      texto: `${primera ? 'Primera' : 'Segunda'} quincena de ${mesNombre(a, m)} (del ${partes(desde)[2]} al ${partes(hasta)[2]})`,
      anterior: { ...anterior, texto: 'la quincena anterior', corto: 'Quincena anterior' },
      archivo: `quincenal-${desde}-al-${hasta}`,
    };
  }
  const [pa, pm] = m === 1 ? [a - 1, 12] : [a, m - 1];
  return {
    tipo: 'mensual',
    nombre: 'Informe mensual',
    desde: ymd(a, m, 1),
    hasta: ymd(a, m, finDeMes(a, m)),
    texto: `Mes de ${mesNombre(a, m)}`,
    anterior: { desde: ymd(pa, pm, 1), hasta: ymd(pa, pm, finDeMes(pa, pm)), texto: `${MESES[pm - 1]} de ${pa}`, corto: MESES[pm - 1].replace(/^./, (x) => x.toUpperCase()) },
    archivo: `mensual-${a}-${pad(m)}`,
  };
}

// ---------- Datos ----------
// Citas entre dos fechas (incluidas), en tramos de 90 días (la base entrega hasta 93 por consulta).
export async function citasEntre(desde, hasta) {
  const pedidos = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 90)) {
    const fin = sumarDias(d, 89) < hasta ? sumarDias(d, 89) : hasta;
    pedidos.push(api.agenda(inicioDia(d), inicioDia(sumarDias(fin, 1))));
  }
  const vistas = new Set();
  return (await Promise.all(pedidos))
    .flat()
    .filter((c) => !vistas.has(c.id) && vistas.add(c.id))
    .sort((x, y) => x.starts_at.localeCompare(y.starts_at));
}

const perdida = (c) => c.status === 'cancelled' || c.status === 'no_show';
// Mismas reglas que la sección Ingresos: atendido = atendidas; perdido = canceladas y no asistió;
// por atender = el resto; previsto = atendido + por atender.
export function medir(citas) {
  const r = { total: citas.length, activas: 0, atendidas: 0, canceladas: 0, noAsistio: 0, porAtenderN: 0, atendido: 0, porAtender: 0, perdido: 0, previsto: 0, web: 0, salon: 0, minutos: 0, sinPrecio: 0 };
  const clientes = new Set();
  for (const c of citas) {
    const v = Number(c.price_cop) || 0;
    if (c.source === 'web') r.web++;
    else r.salon++;
    if (c.status === 'cancelled') (r.canceladas++, (r.perdido += v));
    else if (c.status === 'no_show') (r.noAsistio++, (r.perdido += v));
    else {
      r.activas++;
      r.minutos += (Date.parse(c.ends_at) - Date.parse(c.starts_at)) / 60000;
      if (!v) r.sinPrecio++;
      if (c.status === 'completed') (r.atendidas++, (r.atendido += v), clientes.add(c.customer_id));
      else (r.porAtenderN++, (r.porAtender += v));
    }
  }
  r.previsto = r.atendido + r.porAtender;
  r.clientes = clientes.size;
  r.ticket = r.atendidas ? r.atendido / r.atendidas : 0;
  return r;
}

function agrupar(citas, clave) {
  const m = new Map();
  for (const c of citas) {
    const k = typeof clave === 'function' ? clave(c) : c[clave] || '—';
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(c);
  }
  return m;
}

// ---------- Logo (PNG redondo con borde dorado, como en la web) ----------
async function logoPng() {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = logoSrc();
    await img.decode();
    const lado = 160;
    const cv = document.createElement('canvas');
    cv.width = lado;
    cv.height = lado;
    const c = cv.getContext('2d');
    c.save();
    c.beginPath();
    c.arc(lado / 2, lado / 2, lado / 2 - 6, 0, Math.PI * 2);
    c.closePath();
    c.clip();
    c.fillStyle = `#${C.vino}`;
    c.fillRect(0, 0, lado, lado);
    c.drawImage(img, 6, 6, lado - 12, lado - 12);
    c.restore();
    c.beginPath();
    c.arc(lado / 2, lado / 2, lado / 2 - 4, 0, Math.PI * 2);
    c.lineWidth = 5;
    c.strokeStyle = `#${C.dorado}`;
    c.stroke();
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

// ---------- Piezas comunes de cada hoja ----------
const anchoPx = (w) => Math.round(w * 7 + 5);

// Banda superior con nombre, periodo, fecha de generación y logo a la derecha. Devuelve la fila libre.
function cabecera(h, cols, { subtitulo, meta, logo }) {
  const ultima = cols.length;
  h.alto(1, 44).alto(2, 22).alto(3, 26).alto(4, 10);
  h.pintar(1, 1, 3, ultima, E.banda);
  h.poner(1, 2, 'Spazio Beauty & Nails', E.titulo).unir(1, 2, 1, ultima - 1);
  h.poner(2, 2, subtitulo, E.subtitulo).unir(2, 2, 2, ultima - 1);
  h.poner(3, 2, meta, E.meta).unir(3, 2, 3, ultima - 1);
  if (logo) {
    const anchos = cols.map(anchoPx);
    let x = anchos.reduce((s, w) => s + w, 0) - 88;
    let c = 0;
    while (c < anchos.length - 1 && x >= anchos[c]) x -= anchos[c++];
    h.imagen(logo, { col: c + 1, fila: 1, ancho: 76, alto: 76, dx: Math.max(0, Math.round(x)), dy: 7 });
  }
  return 6;
}

function titulo(h, fila, texto, desde, hasta) {
  h.alto(fila, 26);
  h.poner(fila, desde, texto, E.seccion);
  h.pintar(fila, desde + 1, fila, hasta, E.seccion);
  h.unir(fila, desde, fila, hasta);
  return fila + 1;
}

// Tabla con encabezado, filas con zebra y fila de totales opcional (fórmulas con su valor calculado).
// columnas: [{ titulo, formato, izq, ancho }]; filas: [[valores]]; totales: [valor | 'suma' | { f, v } | null]
function tabla(h, fila, col, columnas, filas, { totales, textoTotal = 'Total', alto = 30 } = {}) {
  h.alto(fila, alto);
  columnas.forEach((c, i) => h.poner(fila, col + i, c.titulo, i === 0 || c.izq ? E.thIzq : E.th));
  const ini = fila + 1;
  filas.forEach((valores, k) => {
    h.alto(ini + k, 20);
    valores.forEach((v, i) => h.poner(ini + k, col + i, v, td(k, columnas[i].formato, { izq: i === 0 || columnas[i].izq, negrita: i === 0 || columnas[i].negrita, color: columnas[i].color })));
  });
  let fin = ini + filas.length - 1;
  if (!filas.length) {
    h.poner(ini, col, 'Sin datos en este periodo', E.vacio);
    h.pintar(ini, col + 1, ini, col + columnas.length - 1, E.vacio);
    h.unir(ini, col, ini, col + columnas.length - 1);
    h.alto(ini, 24);
    fin = ini;
  }
  if (totales && filas.length) {
    const ft = fin + 1;
    h.alto(ft, 22);
    columnas.forEach((c, i) => {
      const t = i === 0 ? textoTotal : totales[i];
      if (t === 'suma') {
        const v = filas.reduce((s, r) => s + (Number(r[i]?.v ?? r[i]) || 0), 0);
        h.poner(ft, col + i, { f: `SUM(${ref(ini, col + i)}:${ref(fin, col + i)})`, v }, tdTotal(c.formato));
      } else h.poner(ft, col + i, t ?? null, tdTotal(c.formato, i === 0));
    });
    fin = ft;
  }
  return { ini, fin: ini + Math.max(filas.length, 1) - 1, siguiente: fin + 2 };
}

const variacion = (actual, antes) => (antes ? actual / antes - 1 : null);
// Celda de variación como fórmula: =SI(anterior=0;"—";actual/anterior-1)
const formulaVariacion = (fa, ca, fb, cb, actual, antes) => ({
  f: `IF(${ref(fb, cb)}=0,"—",${ref(fa, ca)}/${ref(fb, cb)}-1)`,
  v: antes ? actual / antes - 1 : '—',
});

// 'frente a el mismo día' → 'frente al mismo día'
const frenteA = (t) => `frente a ${t}`.replace(/ a el /, ' al ');
const pct = (x) => `${(x * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
const pesos = (n) => `$ ${Math.round(n).toLocaleString('es-CO')}`;

// ---------- Informe de un periodo ----------
export async function informePeriodo(p, { autor }) {
  const [citas, previas, rep, repPrev, logo] = await Promise.all([
    citasEntre(p.desde, p.hasta),
    citasEntre(p.anterior.desde, p.anterior.hasta),
    api.reporte(p.desde, p.hasta).catch(() => null),
    api.reporte(p.anterior.desde, p.anterior.hasta).catch(() => null),
    logoPng(),
  ]);
  const m = medir(citas);
  const a = medir(previas);
  const capacidad = (r) => (r?.profesionales || []).reduce((s, x) => s + x.capacidad, 0);
  const ocupacion = (r, med) => (capacidad(r) ? med.minutos / capacidad(r) : 0);

  const libro = new Libro({ titulo: `${p.nombre} · Spazio`, autor });
  const meta = `Generado el ${ahoraTexto()} · ${autor}`;
  const subtitulo = `${p.nombre} · ${p.texto}`;
  const diario = p.tipo === 'diario';

  // ---- Hoja Resumen ----
  const colsR = [2.5, 36, 18, 18, 16, 3, 11, 11, 11, 11, 11, 11, 11, 11, 11];
  const R = libro.hoja('Resumen', { columnas: colsR, color: C.vino });
  let f = cabecera(R, colsR, { subtitulo, meta, logo });
  f = titulo(R, f, 'Indicadores', 2, 5);
  const indicadores = [
    ['Ingresos de citas atendidas', m.atendido, a.atendido, F.pesos],
    ['Ingresos previstos (atendidas + por atender)', m.previsto, a.previsto, F.pesos],
    ['Por atender', m.porAtender, a.porAtender, F.pesos],
    ['Perdido (canceladas y no asistió)', m.perdido, a.perdido, F.pesos],
    ['Ticket promedio por cita atendida', m.ticket, a.ticket, F.pesos],
    ['Citas (sin contar canceladas)', m.activas, a.activas, F.num],
    ['Citas atendidas', m.atendidas, a.atendidas, F.num],
    ['Canceladas', m.canceladas, a.canceladas, F.num],
    ['No asistió', m.noAsistio, a.noAsistio, F.num],
    ['Reservas por la web', m.web, a.web, F.num],
    ['Citas registradas en el salón', m.salon, a.salon, F.num],
    ['Clientes atendidos', m.clientes, a.clientes, F.num],
    ['Clientes nuevos', rep?.clientes_nuevos ?? 0, repPrev?.clientes_nuevos ?? 0, F.num],
    ['Ocupación del equipo', ocupacion(rep, m), ocupacion(repPrev, a), F.pct],
  ];
  const t = tabla(
    R,
    f,
    2,
    [
      { titulo: 'Indicador' },
      { titulo: diario ? 'Este día' : 'Este periodo', negrita: true },
      { titulo: p.anterior.corto },
      { titulo: 'Variación' },
    ],
    indicadores.map(([n, x, y], i) => [n, x, y, formulaVariacion(f + 1 + i, 3, f + 1 + i, 4, x, y)])
  );
  // Formato propio por fila (pesos, número o porcentaje)
  indicadores.forEach(([, x, y, formato], i) => {
    const fila = t.ini + i;
    R.poner(fila, 3, x, td(i, formato, { negrita: true }));
    R.poner(fila, 4, y, td(i, formato));
    R.poner(fila, 5, formulaVariacion(fila, 3, fila, 4, x, y), td(i, F.variacion));
  });
  f = t.siguiente;
  R.poner(f, 2, `La variación compara con ${p.anterior.texto} (${diaYMes(p.anterior.desde)}${p.anterior.desde !== p.anterior.hasta ? ` al ${diaYMes(p.anterior.hasta)}` : ''}). ▲ subió · ▼ bajó.`, E.nota);
  R.unir(f, 2, f, 5);
  R.alto(f, 28);
  f += 2;

  // Lectura rápida: frases con lo más importante
  f = titulo(R, f, 'Lectura rápida', 2, 5);
  const frases = [];
  if (p.hasta >= hoyYmd()) frases.push(`Este periodo todavía no termina: lo que está por atender (${pesos(m.porAtender)}) se suma a los ingresos atendidos cuando las citas se marcan como atendidas.`);
  const va = variacion(m.atendido, a.atendido);
  if (va === null) frases.push(m.atendido ? `Ingresos atendidos: ${pesos(m.atendido)} (no hubo ingresos en ${p.anterior.texto} para comparar).` : 'Todavía no hay ingresos de citas atendidas en este periodo.');
  else frases.push(`Los ingresos atendidos ${va > 0 ? 'subieron' : va < 0 ? 'bajaron' : 'se mantuvieron'}${va ? ` ${pct(Math.abs(va))}` : ''} ${frenteA(p.anterior.texto)}: ${pesos(m.atendido)} contra ${pesos(a.atendido)}.`);
  const servicios = [...agrupar(citas.filter((c) => !perdida(c)), 'service_name')].map(([n, cs]) => [n, medir(cs)]).sort((x, y) => y[1].previsto - x[1].previsto);
  if (servicios.length) frases.push(`El servicio que más ingresos deja es ${servicios[0][0]}: ${pesos(servicios[0][1].previsto)} previstos en ${servicios[0][1].activas} ${servicios[0][1].activas === 1 ? 'cita' : 'citas'}.`);
  if (!diario) {
    const porDia = dias(p.desde, p.hasta).map((d) => [d, medir(citas.filter((c) => ymdDe(c.starts_at) === d))]);
    const mejor = porDia.reduce((x, y) => (y[1].activas > x[1].activas ? y : x), porDia[0]);
    if (mejor[1].activas) frases.push(`El día con más citas fue el ${fechaLarga(mejor[0])}: ${mejor[1].activas} ${mejor[1].activas === 1 ? 'cita' : 'citas'}.`);
  }
  if (m.total) frases.push(`${m.web} de ${m.total} reservas llegaron por la web (${pct(m.web / m.total)}). Se perdieron ${m.canceladas + m.noAsistio} entre canceladas y no asistió (${pesos(m.perdido)}).`);
  if (capacidad(rep)) frases.push(`El equipo tuvo ocupado el ${pct(ocupacion(rep, m))} de sus horas disponibles.`);
  if (m.sinPrecio) frases.push(`${m.sinPrecio} ${m.sinPrecio === 1 ? 'cita tiene' : 'citas tienen'} «Valor en el salón» y no suman a los ingresos: ponles precio en Servicios y precios para que cuenten.`);
  frases.forEach((tx) => {
    R.alto(f, 34);
    R.poner(f, 2, tx, E.frase);
    R.pintar(f, 3, f, 5, E.frase);
    R.unir(f, 2, f, 5);
    f += 1;
  });

  // ---- Hoja Por día / Por hora ----
  const nombreDetalle = diario ? 'Por hora' : 'Por día';
  const colsD = [2.5, 14, 16, 10, 11, 13, 16, 16, 16, 16];
  const D = libro.hoja(nombreDetalle, { columnas: colsD, color: C.dorado });
  let fd = cabecera(D, colsD, { subtitulo, meta, logo });
  fd = titulo(D, fd, diario ? 'Citas e ingresos por hora' : 'Citas e ingresos por día', 2, 10);
  let filasD;
  if (diario) {
    const porHora = agrupar(citas, (c) => horaDe(c.starts_at));
    const horasDia = [...new Set([...Array.from({ length: 12 }, (_, i) => i + 8), ...porHora.keys()])].sort((x, y) => x - y);
    filasD = horasDia.map((hh) => {
      const r = medir(porHora.get(hh) || []);
      const etiqueta = `${hh % 12 || 12}${hh < 12 ? ' a. m.' : ' p. m.'}`;
      return [etiqueta, hh / 24, r.activas, r.atendidas, r.canceladas + r.noAsistio, r.atendido, r.porAtender, r.previsto, r.perdido];
    });
  } else {
    filasD = dias(p.desde, p.hasta).map((d) => {
      const r = medir(citas.filter((c) => ymdDe(c.starts_at) === d));
      return [`${DIAS[diaSemana(d)]} ${partes(d)[2]}`, serialFecha(d), r.activas, r.atendidas, r.canceladas + r.noAsistio, r.atendido, r.porAtender, r.previsto, r.perdido];
    });
  }
  const tD = tabla(
    D,
    fd,
    2,
    [
      { titulo: diario ? 'Hora' : 'Día' },
      { titulo: diario ? 'Desde' : 'Fecha', formato: diario ? F.hora : F.fecha },
      { titulo: 'Citas', formato: F.num },
      { titulo: 'Atendidas', formato: F.num },
      { titulo: 'Canceladas / no asistió', formato: F.num },
      { titulo: 'Atendido', formato: F.pesos },
      { titulo: 'Por atender', formato: F.pesos },
      { titulo: 'Previsto', formato: F.pesos, negrita: true },
      { titulo: 'Perdido', formato: F.pesos, color: C.rojo },
    ],
    filasD,
    { totales: [null, null, 'suma', 'suma', 'suma', 'suma', 'suma', 'suma', 'suma'] }
  );
  D.congelar(fd);
  D.repetirAlImprimir(fd, fd);

  // ---- Hoja Servicios ----
  const colsS = [2.5, 36, 10, 11, 12, 16, 16, 13, 15];
  const S = libro.hoja('Servicios', { columnas: colsS, color: C.medio });
  let fs = cabecera(S, colsS, { subtitulo, meta, logo });
  fs = titulo(S, fs, 'Servicios', 2, 9);
  const todosServ = [...agrupar(citas, 'service_name')].map(([n, cs]) => [n, medir(cs)]).sort((x, y) => y[1].previsto - x[1].previsto || y[1].activas - x[1].activas);
  const tS = tabla(
    S,
    fs,
    2,
    [
      { titulo: 'Servicio' },
      { titulo: 'Citas', formato: F.num },
      { titulo: 'Atendidas', formato: F.num },
      { titulo: 'Canceladas / no asistió', formato: F.num },
      { titulo: 'Atendido', formato: F.pesos },
      { titulo: 'Previsto', formato: F.pesos, negrita: true },
      { titulo: '% del previsto', formato: F.pct },
      { titulo: 'Ticket promedio', formato: F.pesos },
    ],
    todosServ.map(([n, r], i) => [n, r.activas, r.atendidas, r.canceladas + r.noAsistio, r.atendido, r.previsto, { f: `IF(SUM($G$${fs + 1}:$G$${fs + todosServ.length})=0,0,${ref(fs + 1 + i, 7)}/SUM($G$${fs + 1}:$G$${fs + todosServ.length}))`, v: m.previsto ? r.previsto / m.previsto : 0 }, r.ticket]),
    { totales: [null, 'suma', 'suma', 'suma', 'suma', 'suma', null, null] }
  );

  // ---- Hoja Equipo ----
  const colsE = [2.5, 30, 10, 11, 14, 15, 13, 16, 16];
  const Q = libro.hoja('Equipo', { columnas: colsE, color: C.marron });
  let fq = cabecera(Q, colsE, { subtitulo, meta, logo });
  fq = titulo(Q, fq, 'Equipo', 2, 9);
  const porPro = agrupar(citas, 'professional_name');
  const nombres = [...new Set([...(rep?.profesionales || []).map((x) => x.nombre), ...porPro.keys()])];
  const filasE = nombres
    .map((n) => {
      const r = medir(porPro.get(n) || []);
      const cap = (rep?.profesionales || []).find((x) => x.nombre === n)?.capacidad || 0;
      return [n, r.activas, r.atendidas, r.minutos / 60, cap / 60, cap ? r.minutos / cap : 0, r.atendido, r.previsto];
    })
    .filter((x) => x[1] || x[4])
    .sort((x, y) => y[7] - x[7]);
  tabla(
    Q,
    fq,
    2,
    [
      { titulo: 'Profesional' },
      { titulo: 'Citas', formato: F.num },
      { titulo: 'Atendidas', formato: F.num },
      { titulo: 'Horas ocupadas', formato: F.horas },
      { titulo: 'Horas disponibles', formato: F.horas },
      { titulo: 'Ocupación', formato: F.pct },
      { titulo: 'Atendido', formato: F.pesos },
      { titulo: 'Previsto', formato: F.pesos, negrita: true },
    ],
    filasE,
    { totales: [null, 'suma', 'suma', 'suma', 'suma', null, 'suma', 'suma'] }
  );

  // ---- Hoja Clientes ----
  const colsC = [2.5, 30, 16, 9, 11, 16, 16, 20];
  const K = libro.hoja('Clientes', { columnas: colsC, color: C.dorado });
  let fk = cabecera(K, colsC, { subtitulo, meta, logo });
  fk = titulo(K, fk, 'Clientes del periodo', 2, 8);
  const porCliente = [...agrupar(citas, 'customer_id')]
    .map(([, cs]) => {
      const r = medir(cs);
      const ultima = cs[cs.length - 1];
      return [ultima.customer_name, telefono(ultima.customer_phone), r.activas, r.atendidas, r.atendido, r.previsto, serialFecha(ymdDe(ultima.starts_at))];
    })
    .sort((x, y) => y[5] - x[5] || y[2] - x[2]);
  const tK = tabla(
    K,
    fk,
    2,
    [
      { titulo: 'Cliente' },
      { titulo: 'Celular', izq: true },
      { titulo: 'Citas', formato: F.num },
      { titulo: 'Atendidas', formato: F.num },
      { titulo: 'Atendido', formato: F.pesos },
      { titulo: 'Previsto', formato: F.pesos, negrita: true },
      { titulo: 'Última cita', formato: F.fecha },
    ],
    porCliente,
    { totales: [null, null, 'suma', 'suma', 'suma', 'suma', null] }
  );
  if (porCliente.length) K.filtro(fk, 2, tK.fin, 8);
  K.congelar(fk);

  // ---- Hoja Citas (detalle) ----
  const colsT = [2.5, 15, 11, 10, 26, 15, 30, 22, 10, 14, 14];
  const T = libro.hoja('Citas', { columnas: colsT, color: C.profundo });
  let ft = cabecera(T, colsT, { subtitulo, meta, logo });
  ft = titulo(T, ft, `Detalle de las ${citas.length} citas`, 2, 11);
  const tT = tabla(
    T,
    ft,
    2,
    [
      { titulo: 'Fecha', formato: F.fecha },
      { titulo: 'Hora', formato: F.hora },
      { titulo: 'Código', izq: true },
      { titulo: 'Cliente', izq: true },
      { titulo: 'Celular', izq: true },
      { titulo: 'Servicio', izq: true },
      { titulo: 'Profesional', izq: true },
      { titulo: 'Origen', izq: true },
      { titulo: 'Estado', izq: true },
      { titulo: 'Precio', formato: F.pesos },
    ],
    citas.map((c) => [
      serialFecha(ymdDe(c.starts_at)),
      horaFraccion(c.starts_at),
      c.code || '',
      c.customer_name,
      telefono(c.customer_phone),
      c.service_name,
      c.professional_name,
      c.source === 'web' ? 'Web' : 'Salón',
      ESTADOS[c.status] || c.status,
      Number(c.price_cop) || 0,
    ])
  );
  if (citas.length) T.filtro(ft, 2, tT.fin, 11);
  T.congelar(ft);
  T.repetirAlImprimir(ft, ft);

  // ---- Gráficos en el Resumen ----
  const nD = filasD.length;
  R.grafico({
    tipo: 'columnas',
    titulo: diario ? 'Ingresos por hora' : 'Ingresos por día',
    apilado: true,
    formato: F.pesos,
    series: [
      { nombre: 'Atendido', categorias: refHoja(nombreDetalle, tD.ini, 2, tD.ini + nD - 1), valores: refHoja(nombreDetalle, tD.ini, 7, tD.ini + nD - 1), color: C.vino },
      { nombre: 'Por atender', categorias: refHoja(nombreDetalle, tD.ini, 2, tD.ini + nD - 1), valores: refHoja(nombreDetalle, tD.ini, 8, tD.ini + nD - 1), color: C.dorado },
    ],
    desde: { col: 7, fila: 6 },
    hasta: { col: 16, fila: 24 },
  });
  const nS = Math.min(todosServ.length, 8);
  if (nS) {
    R.grafico({
      tipo: 'barras',
      titulo: 'Ingresos previstos por servicio',
      formato: F.pesos,
      etiquetas: true,
      series: [{ nombre: 'Previsto', categorias: refHoja('Servicios', tS.ini, 2, tS.ini + nS - 1), valores: refHoja('Servicios', tS.ini, 7, tS.ini + nS - 1), color: C.vino }],
      desde: { col: 7, fila: 25 },
      hasta: { col: 16, fila: 25 + Math.max(12, nS * 2 + 4) },
    });
  }

  const blob = await libro.blob();
  return { blob, nombre: `Spazio-informe-${p.archivo}.xlsx` };
}

function telefono(t) {
  const d = String(t || '').replace(/\D/g, '').replace(/^57(?=\d{10}$)/, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : String(t || '');
}

// ---------- Comparativo de todos los meses ----------
export async function informeMeses({ autor, meses = 24 }) {
  const hoy = hoyYmd();
  const [a, m] = partes(hoy);
  const lista = [];
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    lista.push([d.getUTCFullYear(), d.getUTCMonth() + 1]);
  }
  const desde = ymd(lista[0][0], lista[0][1], 1);
  const hasta = ymd(a, m, finDeMes(a, m));
  const [citas, logo] = await Promise.all([citasEntre(desde, hasta), logoPng()]);

  const clave = (c) => ymdDe(c.starts_at).slice(0, 7);
  const porMes = agrupar(citas, clave);
  // Cliente nuevo: su primera cita (entre las que hay en el sistema) cae en ese mes
  const primera = new Map();
  for (const c of citas) if (!primera.has(c.customer_id)) primera.set(c.customer_id, clave(c));
  const nuevosPorMes = new Map();
  for (const mes of primera.values()) nuevosPorMes.set(mes, (nuevosPorMes.get(mes) || 0) + 1);

  // Desde el primer mes con citas hasta el mes actual
  let inicio = lista.findIndex(([y, mm]) => porMes.has(`${y}-${pad(mm)}`));
  if (inicio < 0) inicio = lista.length - 1;
  const usados = lista.slice(inicio).map(([y, mm]) => {
    const k = `${y}-${pad(mm)}`;
    return { y, mm, k, r: medir(porMes.get(k) || []), nuevos: nuevosPorMes.get(k) || 0, enCurso: y === a && mm === m };
  });

  const libro = new Libro({ titulo: 'Comparativo mensual · Spazio', autor });
  const primero = usados[0];
  const subtitulo = `Comparativo de ingresos mes a mes · ${mesNombre(primero.y, primero.mm)} a ${mesNombre(a, m)}`;
  const meta = `Generado el ${ahoraTexto()} · ${autor}`;

  // ---- Hoja Comparativo ----
  const cols = [2.5, 24, 10, 11, 12, 17, 17, 13, 15, 12, 11, 16, 3];
  const H = libro.hoja('Comparativo', { columnas: cols, color: C.vino });
  let f = cabecera(H, cols, { subtitulo, meta, logo });

  // Indicadores generales
  const conIngreso = usados.filter((x) => x.r.atendido > 0);
  const mejor = conIngreso.reduce((x, y) => (y.r.atendido > x.r.atendido ? y : x), conIngreso[0] || usados[0]);
  const cerrados = usados.filter((x) => !x.enCurso);
  const promedio = cerrados.length ? cerrados.reduce((s, x) => s + x.r.atendido, 0) / cerrados.length : 0;
  const total = usados.reduce((s, x) => s + x.r.atendido, 0);
  const ultimoCerrado = cerrados[cerrados.length - 1];
  const penultimo = cerrados[cerrados.length - 2];
  f = titulo(H, f, 'En resumen', 2, 12);
  const resumen = [
    ['Ingresos atendidos en todo el periodo', pesos(total)],
    ['Promedio por mes (meses cerrados)', cerrados.length ? pesos(promedio) : '—'],
    ['Mejor mes', mejor && mejor.r.atendido ? `${mesNombre(mejor.y, mejor.mm)} · ${pesos(mejor.r.atendido)}` : '—'],
    [
      'Último mes cerrado frente al anterior',
      ultimoCerrado && penultimo && penultimo.r.atendido
        ? `${mesNombre(ultimoCerrado.y, ultimoCerrado.mm)}: ${ultimoCerrado.r.atendido >= penultimo.r.atendido ? '▲ subió' : '▼ bajó'} ${pct(Math.abs(ultimoCerrado.r.atendido / penultimo.r.atendido - 1))}`
        : 'Se necesita al menos dos meses cerrados con ingresos',
    ],
  ];
  resumen.forEach(([n, v], i) => {
    H.alto(f + i, 22);
    H.poner(f + i, 2, n, td(i, null, { negrita: true }));
    H.pintar(f + i, 3, f + i, 5, td(i, null, { negrita: true }));
    H.unir(f + i, 2, f + i, 5);
    H.poner(f + i, 6, v, td(i, null, { color: C.vino, negrita: true }));
    H.pintar(f + i, 7, f + i, 12, td(i, null));
    H.unir(f + i, 6, f + i, 12);
  });
  f += resumen.length + 1;

  f = titulo(H, f, 'Mes a mes', 2, 12);
  const cab = f;
  const filas = usados.map((x, i) => {
    const fila = cab + 1 + i;
    const antes = usados[i - 1];
    return [
      `${mesCortoAnio(x.y, x.mm)}${x.enCurso ? ' *' : ''}`,
      x.r.total,
      x.r.atendidas,
      x.r.canceladas + x.r.noAsistio,
      x.r.atendido,
      antes ? { f: `${ref(fila, 6)}-${ref(fila - 1, 6)}`, v: x.r.atendido - antes.r.atendido } : '—',
      antes ? formulaVariacion(fila, 6, fila - 1, 6, x.r.atendido, antes.r.atendido) : '—',
      x.r.ticket,
      x.r.clientes,
      x.nuevos,
      x.r.porAtender,
    ];
  });
  const tabCols = [
    { titulo: 'Mes' },
    { titulo: 'Reservas', formato: F.num },
    { titulo: 'Atendidas', formato: F.num },
    { titulo: 'Canceladas / no asistió', formato: F.num },
    { titulo: 'Ingresos atendidos', formato: F.pesos, negrita: true },
    { titulo: 'Diferencia con el mes anterior', formato: F.difPesos },
    { titulo: 'Variación', formato: F.variacion },
    { titulo: 'Ticket promedio', formato: F.pesos },
    { titulo: 'Clientes atendidos', formato: F.num },
    { titulo: 'Clientes nuevos', formato: F.num },
    { titulo: 'Por atender', formato: F.pesos },
  ];
  const tM = tabla(H, f, 2, tabCols, filas, { totales: [null, 'suma', 'suma', 'suma', 'suma', null, null, null, null, 'suma', 'suma'], alto: 34 });
  // Fila de promedio (meses con citas)
  const fp = tM.fin + 2;
  H.alto(fp, 22);
  // Promedio de los meses cerrados (el mes en curso todavía no está completo), igual que en el resumen
  const soloCerrados = usados.length > 1 && usados[usados.length - 1].enCurso;
  const base = soloCerrados ? usados.slice(0, -1) : usados;
  const finProm = soloCerrados ? tM.fin - 1 : tM.fin;
  H.poner(fp, 2, soloCerrados ? 'Promedio (meses cerrados)' : 'Promedio mensual', tdTotal(null, true));
  [3, 4, 5, 6, 9, 10, 11, 12].forEach((c) => {
    const vals = base.map((x) => [x.r.total, x.r.atendidas, x.r.canceladas + x.r.noAsistio, x.r.atendido, 0, 0, x.r.ticket, x.r.clientes, x.nuevos, x.r.porAtender][c - 3]);
    H.poner(fp, c, { f: `AVERAGE(${ref(tM.ini, c)}:${ref(finProm, c)})`, v: vals.reduce((s, v) => s + v, 0) / (vals.length || 1) }, tdTotal(tabCols[c - 2].formato));
  });
  [7, 8].forEach((c) => H.poner(fp, c, null, tdTotal(null)));
  let fn = fp + 2;
  H.poner(fn, 2, '* Mes en curso: sus cifras van hasta hoy, así que la comparación con el mes anterior todavía no es definitiva. Ingresos atendidos = citas marcadas como atendidas, con el precio guardado al reservar. Cliente nuevo = su primera cita en el sistema cae en ese mes.', E.nota);
  H.unir(fn, 2, fn, 12);
  H.alto(fn, 44);

  // Columnas auxiliares (ocultas) para el gráfico de variación: subió en verde, bajó en rojo
  const cSube = 20;
  const cBaja = 21;
  H.poner(f, cSube, 'Subió', E.th).poner(f, cBaja, 'Bajó', E.th);
  usados.forEach((x, i) => {
    const fila = tM.ini + i;
    const antes = usados[i - 1];
    const v = antes && antes.r.atendido ? x.r.atendido / antes.r.atendido - 1 : 0;
    H.poner(fila, cSube, { f: `IF(ISNUMBER(${ref(fila, 8)}),MAX(${ref(fila, 8)},0),0)`, v: Math.max(v, 0) }, td(i, F.pct));
    H.poner(fila, cBaja, { f: `IF(ISNUMBER(${ref(fila, 8)}),MIN(${ref(fila, 8)},0),0)`, v: Math.min(v, 0) }, td(i, F.pct));
  });
  H.ocultarColumna(cSube).ocultarColumna(cBaja);

  // Gráficos
  const n = usados.length;
  const cats = refHoja('Comparativo', tM.ini, 2, tM.ini + n - 1);
  let fg = fn + 2;
  fg = titulo(H, fg, 'Gráficos', 2, 12);
  const altoG = 18;
  H.grafico({
    tipo: 'columnas',
    titulo: 'Ingresos atendidos por mes',
    formato: F.pesos,
    etiquetas: n <= 14,
    series: [{ nombre: 'Ingresos atendidos', categorias: cats, valores: refHoja('Comparativo', tM.ini, 6, tM.ini + n - 1), color: C.vino }],
    desde: { col: 2, fila: fg },
    hasta: { col: 8, fila: fg + altoG },
  });
  H.grafico({
    tipo: 'columnas',
    titulo: 'Variación frente al mes anterior',
    formato: '0%',
    apilado: true,
    soloVisibles: false,
    series: [
      { nombre: 'Subió', categorias: cats, valores: refHoja('Comparativo', tM.ini, cSube, tM.ini + n - 1), color: C.verde },
      { nombre: 'Bajó', categorias: cats, valores: refHoja('Comparativo', tM.ini, cBaja, tM.ini + n - 1), color: C.rojo },
    ],
    desde: { col: 8, fila: fg },
    hasta: { col: 13, fila: fg + altoG },
  });
  H.grafico({
    tipo: 'lineas',
    titulo: 'Citas atendidas y clientes por mes',
    formato: F.num,
    etiquetas: n <= 14,
    series: [
      { nombre: 'Citas atendidas', categorias: cats, valores: refHoja('Comparativo', tM.ini, 4, tM.ini + n - 1), color: C.vino },
      { nombre: 'Clientes atendidos', categorias: cats, valores: refHoja('Comparativo', tM.ini, 10, tM.ini + n - 1), color: C.dorado },
    ],
    desde: { col: 2, fila: fg + altoG + 1 },
    hasta: { col: 13, fila: fg + altoG * 2 + 1 },
  });

  // ---- Hojas por servicio y por profesional, mes a mes ----
  const matriz = (nombre, campo, etiqueta, color) => {
    const grupos = agrupar(citas, campo);
    const filasM = [...grupos.keys()]
      .map((k) => [k, ...usados.map((x) => medir((porMes.get(x.k) || []).filter((c) => (c[campo] || '—') === k)).atendido)])
      .map((fila) => [...fila, fila.slice(1).reduce((s, v) => s + v, 0)])
      .filter((fila) => fila[fila.length - 1] > 0 || grupos.size <= 12)
      .sort((x, y) => y[y.length - 1] - x[x.length - 1]);
    const colsX = [2.5, 32, ...usados.map(() => 13), 15];
    const X = libro.hoja(nombre, { columnas: colsX, color });
    let fx = cabecera(X, colsX, { subtitulo, meta, logo });
    fx = titulo(X, fx, `Ingresos atendidos por ${etiqueta} y por mes`, 2, colsX.length);
    const tX = tabla(
      X,
      fx,
      2,
      [{ titulo: etiqueta.replace(/^./, (c) => c.toUpperCase()) }, ...usados.map((x) => ({ titulo: mesCortoAnio(x.y, x.mm), formato: F.pesos })), { titulo: 'Total', formato: F.pesos, negrita: true }],
      filasM.map((fila, i) => {
        const r = fx + 1 + i;
        return [...fila.slice(0, -1), { f: `SUM(${ref(r, 3)}:${ref(r, 2 + usados.length)})`, v: fila[fila.length - 1] }];
      }),
      { totales: [null, ...usados.map(() => 'suma'), 'suma'] }
    );
    X.congelar(fx, 2);
    return tX;
  };
  matriz('Servicios por mes', 'service_name', 'servicio', C.dorado);
  matriz('Equipo por mes', 'professional_name', 'profesional', C.marron);

  const blob = await libro.blob();
  return { blob, nombre: `Spazio-comparativo-mensual-${primero.k}-a-${a}-${pad(m)}.xlsx` };
}

export function descargar({ blob, nombre }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

