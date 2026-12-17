// Prepara una foto antes de subirla a la web: la endereza, la reduce y la convierte a WebP (o JPEG
// en navegadores que no generan WebP). Al redibujarla se pierden los datos EXIF: ubicación GPS,
// modelo del celular y fecha no salen del salón.
const MAX_ENTRADA = 25 * 1024 * 1024; // 25 MB: fotos de celular sin recortar
const MAX_SALIDA = 2.8 * 1024 * 1024; // el bucket acepta hasta 3 MB

export const TIPOS_ACEPTADOS = 'image/jpeg,image/png,image/webp';

const aBlob = (canvas, tipo, calidad) => new Promise((r) => canvas.toBlob(r, tipo, calidad));

export async function prepararFoto(archivo, lado = 1600) {
  if (!archivo || !/^image\/(jpeg|png|webp)$/.test(archivo.type)) throw new Error('Usa fotos JPG, PNG o WebP.');
  if (archivo.size > MAX_ENTRADA) throw new Error('La foto pesa más de 25 MB.');
  let bmp;
  try {
    bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('No pudimos abrir esa foto. Prueba con otra en JPG o PNG.');
  }
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * escala));
  const height = Math.max(1, Math.round(bmp.height * escala));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(bmp, 0, 0, width, height);
  bmp.close?.();

  let tipo = 'image/webp';
  let blob = await aBlob(canvas, tipo, 0.82);
  if (!blob || blob.type !== 'image/webp') {
    tipo = 'image/jpeg';
    blob = await aBlob(canvas, tipo, 0.85);
  }
  if (blob && blob.size > MAX_SALIDA) blob = await aBlob(canvas, tipo, 0.68);
  if (!blob || blob.size > MAX_SALIDA) throw new Error('No pudimos reducir esa foto. Prueba con otra.');
  return { blob, ext: tipo === 'image/webp' ? 'webp' : 'jpg', width, height };
}

// ---------- Logo ----------
// El logo se muestra en un círculo (encabezado, pie, ventanas, panel). Se entrega cuadrado de 512 px,
// en WebP o PNG para conservar la transparencia.
export const TIPOS_LOGO = 'image/png,image/webp,image/jpeg,image/svg+xml';
export const FONDOS_LOGO = { transparente: null, crema: '#F8F0EA', blanco: '#FFFFFF', vino: '#5C0406' };
const LADO_LOGO = 512;

// Abre el archivo como algo que el canvas pueda dibujar. SVG pasa por <img> (createImageBitmap no lo lee).
export async function abrirLogo(archivo) {
  if (!archivo || !/^image\/(png|webp|jpeg|svg\+xml)$/.test(archivo.type)) throw new Error('Usa el logo en PNG, SVG, WebP o JPG.');
  if (archivo.size > MAX_ENTRADA) throw new Error('El archivo pesa más de 25 MB.');
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const ancho = img.naturalWidth || LADO_LOGO;
    const alto = img.naturalHeight || LADO_LOGO;
    return { img, ancho, alto, url };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('No pudimos abrir ese archivo. Prueba con el logo en PNG.');
  }
}

// Dibuja el logo en un canvas cuadrado. ajuste 'cubrir' llena el círculo; 'completo' lo deja entero
// con un margen para que no lo corte el borde redondo.
export function dibujarLogo(canvas, { img, ancho, alto }, { ajuste = 'completo', fondo = 'transparente' } = {}) {
  const lado = canvas.width;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, lado, lado);
  if (FONDOS_LOGO[fondo]) {
    c.fillStyle = FONDOS_LOGO[fondo];
    c.fillRect(0, 0, lado, lado);
  }
  // En 'completo' el rectángulo del logo cabe dentro del círculo: su diagonal mide el 94 % del diámetro.
  const escala = ajuste === 'cubrir' ? Math.max(lado / ancho, lado / alto) : (lado * 0.94) / Math.hypot(ancho, alto);
  const w = ancho * escala;
  const h = alto * escala;
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, (lado - w) / 2, (lado - h) / 2, w, h);
}

export async function prepararLogo(abierto, opciones) {
  const canvas = document.createElement('canvas');
  canvas.width = LADO_LOGO;
  canvas.height = LADO_LOGO;
  dibujarLogo(canvas, abierto, opciones);
  let blob = await aBlob(canvas, 'image/webp', 0.92);
  let ext = 'webp';
  if (!blob || blob.type !== 'image/webp') {
    blob = await aBlob(canvas, 'image/png');
    ext = 'png';
  }
  if (!blob || blob.size > MAX_SALIDA) throw new Error('No pudimos preparar ese logo. Prueba con otro archivo.');
  return { blob, ext };
}
