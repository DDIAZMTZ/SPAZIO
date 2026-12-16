// Ingresos (solo administración): previsto, atendido, por atender y perdido, con los días en horizontal.
// Usa el precio que quedó guardado en cada cita al reservarla.
import * as api from '../api.js';
import { el, vaciar, vacio, cargando, boton } from '../ui.js';
import { hoyYmd, sumarDias, inicioDia, ymdDe, diaCorto, diaNum, mesCorto, fechaLarga, diaSemana } from '../../lib/format.js';

const fNum = new Intl.NumberFormat('es-CO');
const pesos = (n) => `$ ${fNum.format(n)}`;
const cita = (n) => `${n} ${n === 1 ? 'cita' : 'citas'}`;

function periodos() {
  const hoy = hoyYmd();
  const [a, m] = hoy.split('-').map(Number);
  const ini = (y, mm) => `${y}-${String(mm).padStart(2, '0')}-01`;
  const inicioMes = ini(a, m);
  const inicioSig = m === 12 ? ini(a + 1, 1) : ini(a, m + 1);
  const inicioAnt = m === 1 ? ini(a - 1, 12) : ini(a, m - 1);
  const lunes = sumarDias(hoy, -((diaSemana(hoy) + 6) % 7));
  return {
    semana: { nombre: 'Esta semana', desde: lunes, hasta: sumarDias(lunes, 6) },
    mes: { nombre: 'Este mes', desde: inicioMes, hasta: sumarDias(inicioSig, -1) },
    anterior: { nombre: 'Mes anterior', desde: inicioAnt, hasta: sumarDias(inicioMes, -1) },
    proximos: { nombre: 'Próximos 30 días', desde: hoy, hasta: sumarDias(hoy, 29) },
  };
}

const estado = { periodo: 'semana', desde: null, hasta: null, dia: '' };

// Suma por estado. Las citas con precio 0 («Valor en el salón») se cuentan aparte.
function calcular(citas) {
  const r = { previsto: 0, atendido: 0, porAtender: 0, perdido: 0, nAtendidas: 0, nPorAtender: 0, nPerdidas: 0, sinPrecio: 0 };
  for (const c of citas) {
    const v = Number(c.price_cop) || 0;
    const perdida = ['cancelled', 'no_show'].includes(c.status);
    if (!v && !perdida) r.sinPrecio++;
    if (c.status === 'completed') (r.atendido += v), r.nAtendidas++;
    else if (perdida) (r.perdido += v), r.nPerdidas++;
    else (r.porAtender += v), r.nPorAtender++;
  }
  r.previsto = r.atendido + r.porAtender;
  return r;
}

function dato(etq, valor, nota, clase = '') {
  return el('div', { class: `ingreso ${clase}` }, el('p', { class: 'ingreso__etq' }, etq), el('p', { class: 'ingreso__valor' }, valor), el('p', { class: 'ingreso__nota' }, nota));
}

function tablaDesglose(titulo, citas, clave) {
  const grupos = new Map();
  for (const c of citas) {
    const k = c[clave] || '—';
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(c);
  }
  const filas = [...grupos].map(([k, cs]) => [k, calcular(cs)]).sort((x, y) => y[1].previsto - x[1].previsto);
  return el(
    'section',
    { class: 'tarjeta' },
    el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, titulo)),
    el(
      'div',
      { class: 'tabla-cont' },
      el(
        'table',
        { class: 'tabla tabla--compacta' },
        el('thead', {}, el('tr', {}, ['', 'Citas', 'Atendido', 'Por atender', 'Previsto'].map((t, i) => el('th', { scope: 'col', class: i ? 'num' : '' }, t)))),
        el(
          'tbody',
          {},
          filas.map(([k, r]) =>
            el(
              'tr',
              {},
              el('td', {}, el('strong', {}, k)),
              el('td', { class: 'num', 'data-etq': 'Citas' }, String(r.nAtendidas + r.nPorAtender)),
              el('td', { class: 'num', 'data-etq': 'Atendido' }, pesos(r.atendido)),
              el('td', { class: 'num', 'data-etq': 'Por atender' }, pesos(r.porAtender)),
              el('td', { class: 'num', 'data-etq': 'Previsto' }, el('strong', {}, pesos(r.previsto)))
            )
          )
        )
      )
    )
  );
}

export async function render(raiz) {
  const opciones = periodos();
  const pestanas = el('div', { class: 'pestanas', role: 'tablist', 'aria-label': 'Periodo' });
  const desde = el('input', { type: 'date', 'aria-label': 'Desde' });
  const hasta = el('input', { type: 'date', 'aria-label': 'Hasta' });
  const resumen = el('section', { class: 'tarjeta ingresos', 'aria-labelledby': 'ing-titulo' });
  const listaDias = el('nav', { class: 'dias-lista', 'aria-label': 'Ingresos por día' });
  const tarjetaDias = el('section', { class: 'tarjeta dias-tarjeta' }, el('h2', { class: 'dias-tarjeta__titulo' }, 'Días'), listaDias);
  const desglose = el('div', { class: 'rejilla-resumen' });
  const zona = el('div', { class: 'reporte' });
  let citas = [];

  const rango = () => (estado.periodo === 'otro' ? { nombre: 'Periodo elegido', desde: estado.desde, hasta: estado.hasta } : opciones[estado.periodo]);

  function pintarPestanas() {
    vaciar(pestanas).append(
      ...Object.entries(opciones).map(([id, o]) =>
        el('button', { type: 'button', role: 'tab', 'aria-selected': String(estado.periodo === id), onclick: () => Object.assign(estado, { periodo: id, dia: '' }) && cargar() }, o.nombre)
      )
    );
    const r = rango();
    desde.value = r.desde;
    hasta.value = r.hasta;
  }
  const alCambiarFechas = () => {
    if (!desde.value || !hasta.value || hasta.value < desde.value) return;
    Object.assign(estado, { periodo: 'otro', desde: desde.value, hasta: hasta.value, dia: '' });
    cargar();
  };
  desde.addEventListener('change', alCambiarFechas);
  hasta.addEventListener('change', alCambiarFechas);

  function pintar() {
    const porDia = new Map();
    for (const c of citas) {
      const ymd = ymdDe(c.starts_at);
      if (!porDia.has(ymd)) porDia.set(ymd, []);
      porDia.get(ymd).push(c);
    }
    if (estado.dia && !porDia.has(estado.dia)) estado.dia = '';
    const sel = estado.dia ? porDia.get(estado.dia) : citas;
    const r = calcular(sel);
    const hoy = hoyYmd();
    const rel = (ymd) => (ymd === hoy ? 'Hoy' : ymd === sumarDias(hoy, 1) ? 'Mañana' : ymd === sumarDias(hoy, -1) ? 'Ayer' : null);

    // Resumen
    vaciar(resumen).append(
      ...[
        el(
          'header',
          { class: 'tarjeta__cabeza' },
          el('h2', { id: 'ing-titulo' }, 'Resumen'),
          el('p', { class: 'sub' }, estado.dia ? `${rel(estado.dia) ? `${rel(estado.dia)}, ` : ''}${fechaLarga(estado.dia)}` : `${rango().nombre}: ${fechaLarga(rango().desde)} al ${fechaLarga(rango().hasta)}`)
        ),
        el(
          'div',
          { class: 'ingresos__grid' },
          dato('Previsto', pesos(r.previsto), `${cita(r.nAtendidas + r.nPorAtender)} ${r.nAtendidas + r.nPorAtender === 1 ? 'activa o atendida' : 'activas o atendidas'}`, 'ingreso--total'),
          dato('Atendido', pesos(r.atendido), cita(r.nAtendidas)),
          dato('Por atender', pesos(r.porAtender), cita(r.nPorAtender)),
          dato('Perdido', pesos(r.perdido), `${cita(r.nPerdidas)} ${r.nPerdidas === 1 ? 'cancelada o sin asistir' : 'canceladas o sin asistir'}`, r.perdido ? 'ingreso--perdido' : '')
        ),
        r.sinPrecio
          ? el('p', { class: 'ayuda' }, `${cita(r.sinPrecio)} con «Valor en el salón» no ${r.sinPrecio === 1 ? 'suma' : 'suman'}: ponle precio al servicio en Servicios y precios para verlo aquí.`)
          : null,
      ].filter(Boolean)
    );

    // Días en horizontal
    const elegir = (ymd) => {
      estado.dia = ymd;
      pintar();
    };
    const total = calcular(citas);
    vaciar(listaDias).append(
      el(
        'button',
        { type: 'button', class: 'dia-item dia-item--todos', 'aria-pressed': String(!estado.dia), onclick: () => elegir('') },
        el('span', { class: 'dia-item__txt' }, el('strong', {}, 'Todo el periodo'), el('span', { class: 'dia-item__plata' }, pesos(total.previsto)), el('span', {}, cita(citas.length)))
      ),
      ...[...porDia].map(([ymd, cs]) => {
        const d = calcular(cs);
        return el(
          'button',
          { type: 'button', class: `dia-item${ymd === hoy ? ' dia-item--hoy' : ''}`, 'aria-pressed': String(estado.dia === ymd), onclick: () => elegir(ymd) },
          el('span', { class: 'dia-item__fecha', 'aria-hidden': 'true' }, el('span', {}, diaCorto(ymd)), el('strong', {}, diaNum(ymd)), el('span', {}, mesCorto(ymd))),
          el(
            'span',
            { class: 'dia-item__txt' },
            el('strong', {}, rel(ymd) || fechaLarga(ymd).split(',')[0].replace(/^./, (x) => x.toUpperCase())),
            el('span', { class: 'dia-item__plata' }, pesos(d.previsto)),
            el('span', {}, `${cita(cs.length)}${d.atendido ? ` · ${pesos(d.atendido)} atendido` : ''}`)
          )
        );
      })
    );
    tarjetaDias.hidden = porDia.size === 0;

    // Desglose de la selección
    vaciar(desglose);
    if (sel.length) desglose.append(tablaDesglose('Por profesional', sel, 'professional_name'), tablaDesglose('Por servicio', sel, 'service_name'));
  }

  async function cargar() {
    pintarPestanas();
    const r = rango();
    if ((new Date(r.hasta) - new Date(r.desde)) / 864e5 > 92) {
      vaciar(zona).append(el('section', { class: 'tarjeta' }, vacio('Elige un periodo de máximo 93 días.')));
      return;
    }
    vaciar(zona).append(cargando('Calculando…'));
    try {
      citas = await api.agenda(inicioDia(r.desde), inicioDia(sumarDias(r.hasta, 1)));
    } catch (err) {
      vaciar(zona).append(vacio(err.message, boton('Reintentar', { onclick: cargar })));
      return;
    }
    vaciar(zona).append(resumen, tarjetaDias, desglose);
    if (!citas.length) {
      vaciar(zona).append(resumen, el('section', { class: 'tarjeta' }, vacio('No hay citas en este periodo. Elige otro rango de fechas.')));
    }
    pintar();
  }

  vaciar(raiz).append(el('div', { class: 'filtros' }, pestanas, el('div', { class: 'rango' }, desde, el('span', { class: 'sub' }, 'a'), hasta)), zona);
  await cargar();
}
