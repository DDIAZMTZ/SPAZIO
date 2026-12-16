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
