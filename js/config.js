// Configuración pública del sitio. Aquí NUNCA va la clave service_role ni ningún secreto:
// solo la dirección del proyecto de Supabase y su clave pública (anon), que es pública por diseño.
// Mientras supabaseUrl esté vacío, el sitio funciona como Fase 1 (informativo) y /reservar
// invita a agendar por WhatsApp.
window.APP_CONFIG = Object.freeze({
  supabaseUrl: '', // ej. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '', // Project Settings → API → anon public
  whatsapp: '', // número con indicativo y sin signos, ej. '573001234567'
  instagram: 'https://www.instagram.com/spaziobeautyandnails/',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Calle+1+%2319C-66+Los+Corales+Valledupar',
});
