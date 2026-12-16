// Lecturas públicas livianas (sin cargar la librería de Supabase): funciones de solo lectura
// y direcciones de las fotos del bucket público 'web'. Solo usa la clave publishable.
const cfg = window.APP_CONFIG || {};

export const configurado = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);

export async function rpcPublica(nombre, params = {}) {
  const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!r.ok) throw new Error(`rpc ${nombre}: ${r.status}`);
  return r.json();
}

// Ruta dentro del bucket ('galeria/<uuid>.webp') → URL pública de la foto.
export function urlFoto(ruta) {
  if (!/^(galeria|promociones)\/[0-9a-f-]{36}\.(webp|jpg)$/.test(String(ruta || ''))) return null;
  return `${cfg.supabaseUrl}/storage/v1/object/public/web/${ruta}`;
}
