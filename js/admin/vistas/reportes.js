// Reportes (solo administración): citas, ingresos, ocupación del equipo y clientes en un periodo.
import * as api from '../api.js';
import { el, vaciar, vacio, cargando, boton } from '../ui.js';
import { hoyYmd, sumarDias, diaNum, mesCorto, fechaLarga, ESTADOS } from '../../lib/format.js';
import { tarjetaExcel } from './exportar.js';

const fNum = new Intl.NumberFormat('es-CO');
const pesos = (n) => `$ ${fNum.format(Math.round(Number(n) || 0))}`;
const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)} %` : '—');
const horas = (min) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};

function periodos() {
  const hoy = hoyYmd();
  const [a, m] = hoy.split('-').map(Number);
  const ini = (y, mm) => `${y}-${String(mm).padStart(2, '0')}-01`;
  const inicioMes = ini(a, m);
  const inicioAnterior = m === 1 ? ini(a - 1, 12) : ini(a, m - 1);
  return {
    mes: { nombre: 'Este mes', desde: inicioMes, hasta: hoy },
    anterior: { nombre: 'Mes anterior', desde: inicioAnterior, hasta: sumarDias(inicioMes, -1) },
    d30: { nombre: 'Últimos 30 días', desde: sumarDias(hoy, -29), hasta: hoy },
    anio: { nombre: 'Este año', desde: `${a}-01-01`, hasta: hoy },
  };
}

const estado = { periodo: 'mes', desde: null, hasta: null };

function kpi(etiqueta, valor, nota) {
  return el('div', { class: 'kpi' }, el('p', { class: 'kpi__etq' }, etiqueta), el('p', { class: 'kpi__valor' }, valor), nota ? el('p', { class: 'kpi__nota' }, nota) : null);
}

// Citas por día: barras de una sola serie (sin leyenda), tooltip al pasar y tabla equivalente para lectores de pantalla.
function grafico(porDia) {
  const max = Math.max(1, ...porDia.map((d) => d.citas));
  const tip = el('div', { class: 'graf__tip', hidden: true, role: 'status' });
  const barras = el('div', { class: 'graf__barras', 'aria-hidden': 'true' });
  porDia.forEach((d, i) => {
    const alto = d.citas ? Math.max(3, (d.citas / max) * 100) : 0;
    const col = el('div', { class: 'graf__col' }, el('span', { class: 'graf__barra' }));
    col.firstChild.style.height = `${alto}%`;
    const mostrar = () => {
      tip.textContent = `${fechaLarga(d.dia)}: ${d.citas} ${d.citas === 1 ? 'cita' : 'citas'}`;
      tip.hidden = false;
      const x = (i + 0.5) / porDia.length;
      tip.style.left = `${x * 100}%`;
      tip.classList.toggle('is-der', x > 0.75);
      tip.classList.toggle('is-izq', x < 0.25);
    };
    col.addEventListener('mouseenter', mostrar);
    col.addEventListener('mouseleave', () => (tip.hidden = true));
    barras.append(col);
  });
  // Etiquetas del eje: primero, medio y último día
  const marcas = [0, Math.floor((porDia.length - 1) / 2), porDia.length - 1].filter((x, i, a) => a.indexOf(x) === i);
  const eje = el('div', { class: 'graf__eje', 'aria-hidden': 'true' }, marcas.map((i) => el('span', {}, `${diaNum(porDia[i].dia)} ${mesCorto(porDia[i].dia)}`)));
  const tabla = el(
    'table',
    { class: 'sr-only' },
    el('caption', {}, 'Citas por día'),
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Día'), el('th', { scope: 'col' }, 'Citas'))),
    el('tbody', {}, porDia.map((d) => el('tr', {}, el('td', {}, fechaLarga(d.dia)), el('td', {}, String(d.citas)))))
  );
  return el(
    'div',
    { class: 'graf' },
    el('div', { class: 'graf__max', 'aria-hidden': 'true' }, `${max}`),
    el('div', { class: 'graf__area' }, barras, tip),
    eje,
    tabla
  );
}

function tablaSimple(cabeceras, filas) {
  return el(
    'div',
    { class: 'tabla-cont' },
    el(
      'table',
      { class: 'tabla tabla--compacta' },
      el('thead', {}, el('tr', {}, cabeceras.map((t, i) => el('th', { scope: 'col', class: i ? 'num' : '' }, t)))),
      el('tbody', {}, filas.map((f) => el('tr', {}, f.map((c, i) => el('td', { class: i ? 'num' : '', 'data-etq': cabeceras[i] }, c)))))
    )
  );
}

export async function render(raiz, ctx) {
  const opciones = periodos();
  const pestanas = el('div', { class: 'pestanas', role: 'tablist', 'aria-label': 'Periodo' });
  const desde = el('input', { type: 'date', 'aria-label': 'Desde' });
  const hasta = el('input', { type: 'date', 'aria-label': 'Hasta' });
  const contenido = el('div', { class: 'reporte' });

  const rango = () =>
    estado.periodo === 'otro' ? { desde: estado.desde, hasta: estado.hasta } : opciones[estado.periodo];

  function pintarPestanas() {
    vaciar(pestanas).append(
      ...Object.entries(opciones).map(([id, o]) =>
        el('button', { type: 'button', role: 'tab', 'aria-selected': String(estado.periodo === id), onclick: () => { estado.periodo = id; cargar(); } }, o.nombre)
      )
    );
    const r = rango();
    desde.value = r.desde;
    hasta.value = r.hasta;
  }
  const alCambiarFechas = () => {
    if (!desde.value || !hasta.value || hasta.value < desde.value) return;
    Object.assign(estado, { periodo: 'otro', desde: desde.value, hasta: hasta.value });
    cargar();
  };
  desde.addEventListener('change', alCambiarFechas);
  hasta.addEventListener('change', alCambiarFechas);

  async function cargar() {
    pintarPestanas();
    const r = rango();
    vaciar(contenido).append(cargando('Calculando…'));
    let d;
    try {
      d = await api.reporte(r.desde, r.hasta);
    } catch (err) {
      vaciar(contenido).append(vacio(err.message, boton('Reintentar', { onclick: cargar })));
      return;
    }
    const e = d.por_estado || {};
    const cancel = (e.cancelled || 0) + (e.no_show || 0);
    const activas = d.total - (e.cancelled || 0);
    const minutos = d.profesionales.reduce((s, p) => s + p.minutos, 0);
    const capacidad = d.profesionales.reduce((s, p) => s + p.capacidad, 0);
    const origen = d.por_origen || {};

    vaciar(contenido);
    if (!d.total) {
      contenido.append(
        el('div', { class: 'kpis' }, kpi('Citas', '0', 'En este periodo'), kpi('Clientes nuevos', String(d.clientes_nuevos), 'Primera reserva en el periodo')),
        el('section', { class: 'tarjeta' }, vacio('No hay citas en este periodo. Elige otro rango de fechas.'))
      );
      return;
    }
    contenido.append(
      el(
        'div',
        { class: 'kpis' },
        kpi('Citas', String(activas), `${origen.web || 0} por la web · ${origen.salon || 0} en el salón`),
        kpi('Atendidas', String(e.completed || 0), `${e.no_show || 0} no asistieron`),
        kpi('Ingresos de atendidas', pesos(d.ingresos_atendidas), `Previsto: ${pesos(d.ingresos_previstos)}`),
        kpi('Ocupación del equipo', pct(minutos, capacidad), capacidad ? `${horas(minutos)} de ${horas(capacidad)}` : 'Sin horarios definidos'),
        kpi('Clientes nuevos', String(d.clientes_nuevos), `${d.clientes_atendidos} atendidos en total`),
        kpi('Cancelaciones', String(cancel), d.total ? `${pct(cancel, d.total)} de las citas` : '')
      ),
      el(
        'section',
        { class: 'tarjeta' },
        el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Citas por día')),
        grafico(d.por_dia)
      ),
      el(
        'div',
        { class: 'rejilla-resumen' },
        el(
          'section',
          { class: 'tarjeta' },
          el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Por profesional')),
          tablaSimple(
            ['Profesional', 'Citas', 'Horas ocupadas', 'Ocupación', 'Ingresos'],
            d.profesionales.map((p) => [p.nombre, String(p.citas), horas(p.minutos), pct(p.minutos, p.capacidad), pesos(p.ingresos)])
          )
        ),
        el(
          'section',
          { class: 'tarjeta' },
          el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Servicios más pedidos')),
          d.servicios.length
            ? tablaSimple(['Servicio', 'Citas', 'Ingresos'], d.servicios.map((s) => [s.nombre, String(s.citas), pesos(s.ingresos)]))
            : vacio('Sin servicios en este periodo.')
        )
      ),
      el(
        'section',
        { class: 'tarjeta' },
        el('header', { class: 'tarjeta__cabeza' }, el('h2', {}, 'Estado de las citas')),
        el(
          'ul',
          { class: 'estados-lista' },
          Object.keys(ESTADOS)
            .filter((k) => e[k])
            .map((k) => el('li', {}, el('span', { class: `badge badge--${k}` }, ESTADOS[k]), el('strong', {}, String(e[k]))))
        ),
        el('p', { class: 'ayuda' }, 'Los ingresos usan el precio del catálogo al momento de reservar. Los servicios con «Valor en el salón» cuentan como $ 0.')
      )
    );
  }

  vaciar(raiz).append(tarjetaExcel(ctx), el('div', { class: 'filtros' }, pestanas, el('div', { class: 'rango' }, desde, el('span', { class: 'sub' }, 'a'), hasta)), contenido);
  await cargar();
}
