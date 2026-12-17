// Escritor de archivos de Excel (.xlsx) sin librerías: hojas con estilos, celdas unidas, fórmulas,
// filtros, imágenes (el logo) y gráficos nativos de Excel. Se arma en el navegador: los datos del
// salón no pasan por ningún servicio externo.
//
//   const libro = new Libro({ titulo, autor });
//   const h = libro.hoja('Resumen', { columnas: [12, 30], cuadricula: false });
//   h.poner(fila, col, valor, estilo);     // fila y col desde 1; valor: número, texto, Date o { f, v }
//   h.unir(1, 1, 1, 6); h.alto(1, 40); h.congelar(5); h.filtro(5, 1, 40, 9);
//   h.imagen(png, { col, fila, ancho, alto });
//   h.grafico({ tipo: 'columnas', titulo, series: [...], desde: { col, fila }, hasta: { col, fila } });
//   const blob = await libro.blob();

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const NS_XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const T_DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Texto seguro para XML: sin caracteres de control (Excel no abre el archivo si los encuentra).
export function esc(t) {
  return String(t ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function letra(col) {
  let s = '';
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
export const ref = (fila, col) => `${letra(col)}${fila}`;
export const rango = (f1, c1, f2, c2) => `${ref(f1, c1)}:${ref(f2, c2)}`;
// Referencia absoluta a otra hoja, para fórmulas y gráficos: 'Por día'!$B$7:$B$13
export const refHoja = (hoja, f1, c1, f2 = f1, c2 = c1) => `'${hoja.replace(/'/g, "''")}'!$${letra(c1)}$${f1}:$${letra(c2)}$${f2}`;

// Fecha de Excel: días desde el 30-12-1899. La fecha llega como 'AAAA-MM-DD' (día del salón).
export function serialFecha(ymd) {
  const [a, m, d] = ymd.split('-').map(Number);
  return (Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
}

// ---------- Estilos ----------
// Un estilo es { fuente: { negrita, cursiva, tam, color, nombre, subrayado }, relleno: 'RRGGBB',
// borde: { arriba, abajo, izq, der } (color o { color, grueso }), alin: { h, v, ajustar, sangria }, formato }.
class Estilos {
  constructor() {
    this.fuentes = ['<font><sz val="11"/><color rgb="FF2B0A0B"/><name val="Calibri"/><family val="2"/></font>'];
    this.rellenos = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
    this.bordes = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
    this.formatos = [];
    this.xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    this.cache = new Map();
  }
  indice(lista, xml) {
    let i = lista.indexOf(xml);
    if (i < 0) i = lista.push(xml) - 1;
    return i;
  }
  formato(codigo) {
    if (!codigo) return 0;
    const fijos = { General: 0, '0': 1, '0.00': 2, '#,##0': 3, '0%': 9, '0.00%': 10 };
    if (codigo in fijos) return fijos[codigo];
    let f = this.formatos.find((x) => x.codigo === codigo);
    if (!f) this.formatos.push((f = { id: 164 + this.formatos.length, codigo }));
    return f.id;
  }
  id(e) {
    if (!e) return 0;
    const clave = JSON.stringify(e);
    if (this.cache.has(clave)) return this.cache.get(clave);
    const fu = e.fuente || {};
    const fuente =
      '<font>' +
      (fu.negrita ? '<b/>' : '') +
      (fu.cursiva ? '<i/>' : '') +
      (fu.subrayado ? '<u/>' : '') +
      `<sz val="${fu.tam || 11}"/><color rgb="FF${fu.color || '2B0A0B'}"/><name val="${esc(fu.nombre || 'Calibri')}"/><family val="${fu.nombre && /Georgia|Cambria|Times/.test(fu.nombre) ? 1 : 2}"/>` +
      '</font>';
    const fontId = this.indice(this.fuentes, fuente);
    const fillId = e.relleno
      ? this.indice(this.rellenos, `<fill><patternFill patternType="solid"><fgColor rgb="FF${e.relleno}"/><bgColor indexed="64"/></patternFill></fill>`)
      : 0;
    let borderId = 0;
    if (e.borde) {
      const lado = (nombre, v) => {
        if (!v) return `<${nombre}/>`;
        const o = typeof v === 'string' ? { color: v } : v;
        return `<${nombre} style="${o.grueso ? 'medium' : 'thin'}"><color rgb="FF${o.color}"/></${nombre}>`;
      };
      const b = e.borde;
      borderId = this.indice(this.bordes, `<border>${lado('left', b.izq)}${lado('right', b.der)}${lado('top', b.arriba)}${lado('bottom', b.abajo)}<diagonal/></border>`);
    }
    const numFmtId = this.formato(e.formato);
    const al = e.alin;
    const alin = al
      ? `<alignment${al.h ? ` horizontal="${al.h}"` : ''}${al.v ? ` vertical="${al.v}"` : ''}${al.ajustar ? ' wrapText="1"' : ''}${al.sangria ? ` indent="${al.sangria}"` : ''}/>`
      : '';
    const xf =
      `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"` +
      `${numFmtId ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''}${alin ? ' applyAlignment="1">' + alin + '</xf>' : '/>'}`;
    const id = this.indice(this.xfs, xf);
    this.cache.set(clave, id);
    return id;
  }
  xml() {
    const nf = this.formatos.length
      ? `<numFmts count="${this.formatos.length}">${this.formatos.map((f) => `<numFmt numFmtId="${f.id}" formatCode="${esc(f.codigo)}"/>`).join('')}</numFmts>`
      : '';
    return (
      XML +
      `<styleSheet xmlns="${NS_MAIN}">${nf}` +
      `<fonts count="${this.fuentes.length}">${this.fuentes.join('')}</fonts>` +
      `<fills count="${this.rellenos.length}">${this.rellenos.join('')}</fills>` +
      `<borders count="${this.bordes.length}">${this.bordes.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }
}

// ---------- Gráficos ----------
function texto(t, { tam = 1000, negrita = false, color = '6B4A46', fuente = 'Calibri' } = {}) {
  return `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${tam}" b="${negrita ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${fuente}"/></a:defRPr></a:pPr><a:endParaRPr lang="es-CO"/></a:p></c:txPr>`;
}
function tituloGrafico(t) {
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1300" b="1"><a:solidFill><a:srgbClr val="2B0A0B"/></a:solidFill><a:latin typeface="Georgia"/></a:defRPr></a:pPr><a:r><a:rPr lang="es-CO" sz="1300" b="1"><a:solidFill><a:srgbClr val="2B0A0B"/></a:solidFill><a:latin typeface="Georgia"/></a:rPr><a:t>${esc(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
}
const relleno = (color) => `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>`;
const linea = (color, ancho = 28575) =>
  `<c:spPr><a:ln w="${ancho}" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:round/></a:ln></c:spPr>`;
function etiquetas(formato, pos) {
  return (
    '<c:dLbls>' +
    `<c:numFmt formatCode="${esc(formato)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>` +
    texto('', { tam: 900, negrita: true, color: '2B0A0B' }) +
    (pos ? `<c:dLblPos val="${pos}"/>` : '') +
    '<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>' +
    '</c:dLbls>'
  );
}

// g: { tipo: 'columnas' | 'barras' | 'lineas', titulo, apilado, formato, etiquetas, leyenda,
//      series: [{ nombre, categorias: refHoja(...), valores: refHoja(...), color }] }
function graficoXml(g) {
  const formato = g.formato || 'General';
  const series = g.series
    .map((s, i) => {
      const cab = `<c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.nombre)}</c:v></c:tx>`;
      const datos = `<c:cat><c:strRef><c:f>${esc(s.categorias)}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>${esc(s.valores)}</c:f></c:numRef></c:val>`;
      if (g.tipo === 'lineas') {
        return (
          `<c:ser>${cab}${linea(s.color)}` +
          `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr><a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:marker>` +
          `${g.etiquetas ? etiquetas(formato, 't') : ''}${datos}<c:smooth val="0"/></c:ser>`
        );
      }
      return `<c:ser>${cab}${relleno(s.color)}<c:invertIfNegative val="0"/>${g.etiquetas ? etiquetas(formato, g.apilado ? 'ctr' : 'outEnd') : ''}${datos}</c:ser>`;
    })
    .join('');
  const ejeCat = `<c:catAx><c:axId val="500"/><c:scaling><c:orientation val="${g.tipo === 'barras' ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${g.tipo === 'barras' ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D9C3B6"/></a:solidFill></a:ln></c:spPr>${texto('', { tam: 900 })}<c:crossAx val="501"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const ejeVal = `<c:valAx><c:axId val="501"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${g.tipo === 'barras' ? 1 : 0}"/><c:axPos val="${g.tipo === 'barras' ? 't' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="EFE3DB"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${esc(formato)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${texto('', { tam: 900 })}<c:crossAx val="500"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  const cuerpo =
    g.tipo === 'lineas'
      ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/><c:axId val="500"/><c:axId val="501"/></c:lineChart>`
      : `<c:barChart><c:barDir val="${g.tipo === 'barras' ? 'bar' : 'col'}"/><c:grouping val="${g.apilado ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${series}<c:gapWidth val="${g.tipo === 'barras' ? 45 : 70}"/>${g.apilado ? '<c:overlap val="100"/>' : '<c:overlap val="-10"/>'}<c:axId val="500"/><c:axId val="501"/></c:barChart>`;
  const leyenda = g.leyenda ?? g.series.length > 1;
  return (
    XML +
    `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:lang val="es-CO"/><c:roundedCorners val="0"/>` +
    `<c:chart>${tituloGrafico(g.titulo)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${cuerpo}${ejeCat}${ejeVal}` +
    '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>' +
    (leyenda ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${texto('', { tam: 900 })}</c:legend>` : '') +
    `<c:plotVisOnly val="${g.soloVisibles === false ? 0 : 1}"/><c:dispBlanksAs val="gap"/></c:chart>` +
    '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="EBD9CF"/></a:solidFill></a:ln></c:spPr>' +
    '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="es-CO"/></a:p></c:txPr>' +
    '<c:printSettings><c:headerFooter/><c:pageMargins b="0.75" l="0.7" r="0.7" t="0.75" header="0.3" footer="0.3"/><c:pageSetup/></c:printSettings>' +
    '</c:chartSpace>'
  );
}

// ---------- Hojas ----------
class Hoja {
  constructor(libro, nombre, { columnas = [], cuadricula = false, horizontal = true, zoom = 100, color } = {}) {
    this.libro = libro;
    this.nombre = nombre.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ');
    this.columnas = columnas;
    this.cuadricula = cuadricula;
    this.horizontal = horizontal;
    this.zoom = zoom;
    this.color = color;
    this.filas = new Map(); // fila → Map(col → xml)
    this.altos = new Map();
    this.uniones = [];
    this.ocultas = new Set();
    this.dibujos = []; // { tipo: 'imagen' | 'grafico', ... }
    this.congelada = null;
    this.autofiltro = null;
    this.tituloImpresion = null;
  }
  poner(fila, col, valor, estilo) {
    const s = this.libro.estilos.id(estilo);
    const r = ref(fila, col);
    let xml;
    if (valor === null || valor === undefined || valor === '') xml = `<c r="${r}" s="${s}"/>`;
    else if (typeof valor === 'object' && 'f' in valor) {
      const v = valor.v;
      const tipo = typeof v === 'string' ? ' t="str"' : '';
      xml = `<c r="${r}" s="${s}"${tipo}><f>${esc(valor.f)}</f>${v === undefined || v === null ? '' : `<v>${esc(v)}</v>`}</c>`;
    } else if (typeof valor === 'number') xml = Number.isFinite(valor) ? `<c r="${r}" s="${s}"><v>${valor}</v></c>` : `<c r="${r}" s="${s}"/>`;
    else if (typeof valor === 'boolean') xml = `<c r="${r}" s="${s}" t="b"><v>${valor ? 1 : 0}</v></c>`;
    else xml = `<c r="${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(valor)}</t></is></c>`;
    if (!this.filas.has(fila)) this.filas.set(fila, new Map());
    this.filas.get(fila).set(col, xml);
    return this;
  }
  // Pone varios valores seguidos en una fila. estilos: uno para todas o una lista por columna.
  fila(fila, col, valores, estilos) {
    valores.forEach((v, i) => this.poner(fila, col + i, v, Array.isArray(estilos) ? estilos[i] : estilos));
    return this;
  }
  // Da estilo a un rango sin valores (fondos de bandas, bordes de celdas unidas).
  pintar(f1, c1, f2, c2, estilo) {
    for (let f = f1; f <= f2; f++) for (let c = c1; c <= c2; c++) if (!this.filas.get(f)?.has(c)) this.poner(f, c, null, estilo);
    return this;
  }
  unir(f1, c1, f2, c2) {
    this.uniones.push(rango(f1, c1, f2, c2));
    return this;
  }
  alto(fila, puntos) {
    this.altos.set(fila, puntos);
    return this;
  }
  ocultarColumna(col) {
    this.ocultas.add(col);
    return this;
  }
  congelar(filas, cols = 0) {
    this.congelada = { filas, cols };
    return this;
  }
  filtro(f1, c1, f2, c2) {
    this.autofiltro = { f1, c1, f2, c2 };
    return this;
  }
  repetirAlImprimir(f1, f2) {
    this.tituloImpresion = { f1, f2 };
    return this;
  }
  // png: Uint8Array. Posición en columna/fila (desde 1) con desplazamiento en píxeles; tamaño en píxeles.
  imagen(png, { col, fila, ancho, alto, dx = 0, dy = 0 }) {
    this.dibujos.push({ tipo: 'imagen', png, col, fila, ancho, alto, dx, dy });
    return this;
  }
  grafico(g) {
    this.dibujos.push({ tipo: 'grafico', g });
    return this;
  }

  xml(indice) {
    // Columnas con ancho propio y, más allá, las ocultas (datos auxiliares de los gráficos)
    const total = Math.max(this.columnas.length, ...this.ocultas, 0);
    const defs = [];
    for (let i = 1; i <= total; i++) {
      const w = this.columnas[i - 1];
      const oculta = this.ocultas.has(i);
      if (w === undefined && !oculta) continue;
      defs.push(`<col min="${i}" max="${i}" width="${w ?? 9}"${w !== undefined ? ' customWidth="1"' : ''}${oculta ? ' hidden="1"' : ''}/>`);
    }
    const cols = defs.length ? `<cols>${defs.join('')}</cols>` : '';
    const filas = [...new Set([...this.filas.keys(), ...this.altos.keys()])].sort((a, b) => a - b);
    const datos = filas
      .map((f) => {
        const celdas = this.filas.get(f);
        const alto = this.altos.has(f) ? ` ht="${this.altos.get(f)}" customHeight="1"` : '';
        const cs = celdas ? [...celdas.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('') : '';
        return `<row r="${f}"${alto}>${cs}</row>`;
      })
      .join('');
    let panel = '';
    if (this.congelada) {
      const { filas: fz, cols: cz } = this.congelada;
      const arriba = ref(fz + 1, cz + 1);
      const zona = fz && cz ? 'bottomRight' : fz ? 'bottomLeft' : 'topRight';
      panel = `<pane${cz ? ` xSplit="${cz}"` : ''}${fz ? ` ySplit="${fz}"` : ''} topLeftCell="${arriba}" activePane="${zona}" state="frozen"/><selection pane="${zona}" activeCell="${arriba}" sqref="${arriba}"/>`;
    }
    const vista = `<sheetViews><sheetView workbookViewId="0"${this.cuadricula ? '' : ' showGridLines="0"'}${indice === 0 ? ' tabSelected="1"' : ''}${this.zoom !== 100 ? ` zoomScale="${this.zoom}"` : ''}>${panel}</sheetView></sheetViews>`;
    const pr = `<sheetPr>${this.color ? `<tabColor rgb="FF${this.color}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr>`;
    const filtro = this.autofiltro ? `<autoFilter ref="${rango(this.autofiltro.f1, this.autofiltro.c1, this.autofiltro.f2, this.autofiltro.c2)}"/>` : '';
    const uniones = this.uniones.length ? `<mergeCells count="${this.uniones.length}">${this.uniones.map((u) => `<mergeCell ref="${u}"/>`).join('')}</mergeCells>` : '';
    const pagina = `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="1" orientation="${this.horizontal ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8Spazio Beauty &amp;&amp; Nails&amp;R&amp;8Página &amp;P de &amp;N</oddFooter></headerFooter>`;
    const dibujo = this.dibujos.length ? '<drawing r:id="rId1"/>' : '';
    return (
      XML +
      `<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_R}">${pr}${vista}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${datos}</sheetData>${filtro}${uniones}${pagina}${dibujo}</worksheet>`
    );
  }
}

// Ancla de un dibujo: de columna/fila (desde 1) más desplazamiento en píxeles, con su tamaño en EMU.
const EMU = 9525; // por píxel
function anclaUnaCelda({ col, fila, dx = 0, dy = 0, ancho, alto }) {
  return `<xdr:from><xdr:col>${col - 1}</xdr:col><xdr:colOff>${dx * EMU}</xdr:colOff><xdr:row>${fila - 1}</xdr:row><xdr:rowOff>${dy * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${ancho * EMU}" cy="${alto * EMU}"/>`;
}
function anclaDosCeldas(d, h) {
  return `<xdr:from><xdr:col>${d.col - 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${d.fila - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${h.col - 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${h.fila - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`;
}

// ---------- Libro ----------
export class Libro {
  constructor({ titulo = 'Informe', autor = 'Spazio' } = {}) {
    this.titulo = titulo;
    this.autor = autor;
    this.estilos = new Estilos();
    this.hojas = [];
  }
  hoja(nombre, opciones) {
    const h = new Hoja(this, nombre, opciones);
    this.hojas.push(h);
    return h;
  }
  archivos() {
    const f = {};
    const tipos = [
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Default Extension="png" ContentType="image/png"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
    ];
    let nImagen = 0;
    const medios = new Map();
    let nGrafico = 0;
    let nDibujo = 0;
    const definidos = [];
    this.hojas.forEach((h, i) => {
      const n = i + 1;
      tipos.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
      f[`xl/worksheets/sheet${n}.xml`] = h.xml(i);
      if (h.autofiltro) {
        const a = h.autofiltro;
        definidos.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(refHoja(h.nombre, a.f1, a.c1, a.f2, a.c2))}</definedName>`);
      }
      if (h.tituloImpresion) {
        definidos.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(h.nombre.replace(/'/g, "''"))}'!$${h.tituloImpresion.f1}:$${h.tituloImpresion.f2}</definedName>`);
      }
      if (!h.dibujos.length) return;
      const d = ++nDibujo;
      tipos.push(`<Override PartName="/xl/drawings/drawing${d}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      f[`xl/worksheets/_rels/sheet${n}.xml.rels`] =
        XML + `<Relationships xmlns="${NS_PR}"><Relationship Id="rId1" Type="${T_DOC}/drawing" Target="../drawings/drawing${d}.xml"/></Relationships>`;
      const rels = [];
      const anclas = h.dibujos.map((x, k) => {
        const rid = `rId${k + 1}`;
        if (x.tipo === 'imagen') {
          // La misma imagen (el logo en cada hoja) se guarda una sola vez
          let m = medios.get(x.png);
          if (!m) {
            m = ++nImagen;
            medios.set(x.png, m);
            f[`xl/media/image${m}.png`] = x.png;
          }
          rels.push(`<Relationship Id="${rid}" Type="${T_DOC}/image" Target="../media/image${m}.png"/>`);
          return (
            `<xdr:oneCellAnchor>${anclaUnaCelda(x)}<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${k + 2}" name="Logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>` +
            `<xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
            `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${x.ancho * EMU}" cy="${x.alto * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`
          );
        }
        const c = ++nGrafico;
        tipos.push(`<Override PartName="/xl/charts/chart${c}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        f[`xl/charts/chart${c}.xml`] = graficoXml(x.g);
        rels.push(`<Relationship Id="${rid}" Type="${T_DOC}/chart" Target="../charts/chart${c}.xml"/>`);
        return (
          `<xdr:twoCellAnchor editAs="oneCell">${anclaDosCeldas(x.g.desde, x.g.hasta)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${k + 2}" name="${esc(x.g.titulo)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
          '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
          `<a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
        );
      });
      f[`xl/drawings/drawing${d}.xml`] = XML + `<xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">${anclas.join('')}</xdr:wsDr>`;
      f[`xl/drawings/_rels/drawing${d}.xml.rels`] = XML + `<Relationships xmlns="${NS_PR}">${rels.join('')}</Relationships>`;
    });

    f['[Content_Types].xml'] = XML + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${tipos.join('')}</Types>`;
    f['_rels/.rels'] =
      XML +
      `<Relationships xmlns="${NS_PR}"><Relationship Id="rId1" Type="${T_DOC}/officeDocument" Target="xl/workbook.xml"/>` +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      `<Relationship Id="rId3" Type="${T_DOC}/extended-properties" Target="docProps/app.xml"/></Relationships>`;
    const ahora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    f['docProps/core.xml'] =
      XML +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${esc(this.titulo)}</dc:title><dc:creator>${esc(this.autor)}</dc:creator><cp:lastModifiedBy>${esc(this.autor)}</cp:lastModifiedBy>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${ahora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${ahora}</dcterms:modified></cp:coreProperties>`;
    f['docProps/app.xml'] =
      XML + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Spazio · Panel de reservas</Application></Properties>';
    f['xl/workbook.xml'] =
      XML +
      `<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_R}"><workbookPr/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000" activeTab="0"/></bookViews>` +
      `<sheets>${this.hojas.map((h, i) => `<sheet name="${esc(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>` +
      (definidos.length ? `<definedNames>${definidos.join('')}</definedNames>` : '') +
      '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
    f['xl/_rels/workbook.xml.rels'] =
      XML +
      `<Relationships xmlns="${NS_PR}">${this.hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="${T_DOC}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}` +
      `<Relationship Id="rId${this.hojas.length + 1}" Type="${T_DOC}/styles" Target="styles.xml"/></Relationships>`;
    f['xl/styles.xml'] = this.estilos.xml();
    return f;
  }
  async blob() {
    const zip = await comprimir(this.archivos());
    return new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
}

// ---------- ZIP ----------
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(datos) {
  let c = 0xffffffff;
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function desinflar(datos) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const flujo = new Blob([datos]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  } catch {
    return null;
  }
}

export async function comprimir(archivos) {
  const cod = new TextEncoder();
  const partes = [];
  const central = [];
  let desplazamiento = 0;
  // Fecha MS-DOS fija (el contenido ya lleva su propia fecha en docProps)
  const hora = 0;
  const fecha = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const datos = typeof contenido === 'string' ? cod.encode(contenido) : contenido;
    const nom = cod.encode(nombre);
    const crc = crc32(datos);
    const comprimido = await desinflar(datos);
    const usa = comprimido && comprimido.length < datos.length;
    const cuerpo = usa ? comprimido : datos;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres en UTF-8
    local.setUint16(8, usa ? 8 : 0, true);
    local.setUint16(10, hora, true);
    local.setUint16(12, fecha, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, cuerpo.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nom.length, true);
    local.setUint16(28, 0, true);
    partes.push(new Uint8Array(local.buffer), nom, cuerpo);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, usa ? 8 : 0, true);
    cd.setUint16(12, hora, true);
    cd.setUint16(14, fecha, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, cuerpo.length, true);
    cd.setUint32(24, datos.length, true);
    cd.setUint16(28, nom.length, true);
    cd.setUint32(42, desplazamiento, true);
    central.push(new Uint8Array(cd.buffer), nom);
    desplazamiento += 30 + nom.length + cuerpo.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, Object.keys(archivos).length, true);
  fin.setUint16(10, Object.keys(archivos).length, true);
  fin.setUint32(12, tamCentral, true);
  fin.setUint32(16, desplazamiento, true);
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)];
  const salida = new Uint8Array(todo.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of todo) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}
