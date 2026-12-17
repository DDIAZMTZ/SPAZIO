// Tarjeta "Informe en Excel" de Reportes: diario, semanal, quincenal, mensual o todos los meses.
import { el, boton, I, toast, trabajando } from '../ui.js';
import { hoyYmd, sumarDias } from '../../lib/format.js';

const TIPOS = [
  ['diario', 'Diario'],
  ['semanal', 'Semanal'],
  ['quincenal', 'Quincenal'],
  ['mensual', 'Mensual'],
  ['meses', 'Todos los meses'],
];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Últimos 24 meses, del más reciente al más antiguo: [{ valor: 'AAAA-MM', texto: 'diciembre de 2026' }]
function ultimosMeses() {
  const [a, m] = hoyYmd().split('-').map(Number);
  return Array.from({ length: 24 }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    const y = d.getUTCFullYear();
    const mm = d.getUTCMonth() + 1;
    return { valor: `${y}-${String(mm).padStart(2, '0')}`, texto: `${MESES[mm - 1]} de ${y}` };
  });
}

export function tarjetaExcel(ctx) {
  const estado = { tipo: 'mensual', fecha: hoyYmd(), mes: hoyYmd().slice(0, 7), quincena: Number(hoyYmd().slice(8)) <= 15 ? 1 : 2 };
  const meses = ultimosMeses();
  const fecha = el('input', { type: 'date', value: estado.fecha, max: sumarDias(hoyYmd(), 366), 'aria-label': 'Fecha' });
  const mes = el('select', { 'aria-label': 'Mes' }, meses.map((x) => el('option', { value: x.valor }, x.texto)));
  const quincena = el('select', { 'aria-label': 'Quincena' }, el('option', { value: '1' }, 'Primera (del 1 al 15)'), el('option', { value: '2' }, 'Segunda (del 16 al último día)'));
  quincena.value = String(estado.quincena);
  const campos = el('div', { class: 'excel__campos' });
  const rango = el('p', { class: 'excel__rango', 'aria-live': 'polite' });
  const descargarBtn = boton('Descargar Excel', { clase: 'btn', ico: I.descargar });

  // Fecha de referencia del periodo elegido
  const referencia = () => {
    if (estado.tipo === 'diario' || estado.tipo === 'semanal') return estado.fecha;
    if (estado.tipo === 'quincenal') return `${estado.mes}-${estado.quincena === 1 ? '01' : '16'}`;
    return `${estado.mes}-01`;
  };

  async function pintar() {
    campos.replaceChildren();
    if (estado.tipo === 'diario') campos.append(el('label', { class: 'excel__campo' }, el('span', {}, 'Día'), fecha));
    if (estado.tipo === 'semanal') campos.append(el('label', { class: 'excel__campo' }, el('span', {}, 'Cualquier día de la semana'), fecha));
    if (estado.tipo === 'quincenal') campos.append(el('label', { class: 'excel__campo' }, el('span', {}, 'Mes'), mes), el('label', { class: 'excel__campo' }, el('span', {}, 'Quincena'), quincena));
    if (estado.tipo === 'mensual') campos.append(el('label', { class: 'excel__campo' }, el('span', {}, 'Mes'), mes));
    if (estado.tipo === 'meses') {
      rango.textContent = 'Todos los meses desde la primera cita registrada hasta hoy (hasta 24 meses), con la variación de los ingresos mes a mes y gráficos.';
      return;
    }
    const { periodo } = await import('../informe.js');
    const p = periodo(estado.tipo, referencia());
    rango.textContent = `${p.texto}. Se compara con ${p.anterior.texto}.`;
  }

  fecha.addEventListener('change', () => {
    if (!fecha.value) return;
    estado.fecha = fecha.value;
    pintar();
  });
  mes.addEventListener('change', () => ((estado.mes = mes.value), pintar()));
  quincena.addEventListener('change', () => ((estado.quincena = Number(quincena.value)), pintar()));

  const tipos = el(
    'div',
    { class: 'logo-opciones excel__tipos', role: 'radiogroup', 'aria-label': 'Tipo de informe' },
    TIPOS.map(([valor, texto]) =>
      el(
        'label',
        { class: 'logo-opcion' },
        el('input', {
          type: 'radio',
          name: 'excel-tipo',
          value: valor,
          checked: valor === estado.tipo,
          onchange: () => {
            estado.tipo = valor;
            pintar();
          },
        }),
        el('span', {}, texto)
      )
    )
  );

  descargarBtn.addEventListener('click', () =>
    trabajando(descargarBtn, async () => {
      const etiqueta = descargarBtn.lastChild;
      const antes = etiqueta.textContent;
      etiqueta.textContent = 'Preparando…';
      try {
        const informe = await import('../informe.js');
        const autor = ctx.perfil?.full_name || 'Spazio';
        const archivo =
          estado.tipo === 'meses' ? await informe.informeMeses({ autor }) : await informe.informePeriodo(informe.periodo(estado.tipo, referencia()), { autor });
        informe.descargar(archivo);
        toast(`Listo: ${archivo.nombre}`);
      } catch (err) {
        console.error(err);
        toast(err.message || 'No pudimos preparar el informe. Inténtalo de nuevo.', 'error');
      } finally {
        etiqueta.textContent = antes;
      }
    })
  );

  pintar();
  mes.value = estado.mes;
  return el(
    'section',
    { class: 'tarjeta excel' },
    el(
      'header',
      { class: 'excel__cabeza' },
      el('div', {}, el('h2', {}, 'Informe en Excel'), el('p', { class: 'sub' }, 'Con el logo del salón, gráficos, el detalle de cada cita y la comparación con el periodo anterior.'))
    ),
    tipos,
    el('div', { class: 'excel__fila' }, campos, descargarBtn),
    rango
  );
}

