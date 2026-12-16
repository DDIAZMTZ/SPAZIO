// Un solo cliente de Supabase con la clave pública (anon). Nunca la clave de servicio.
import { createClient } from '../../vendor/supabase.js';

const cfg = window.APP_CONFIG || {};

// Se guarda antes de crear el cliente, porque el cliente limpia el hash de la URL al leer la sesión.
export const hashInicial = window.location.hash;

export const configurado = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);

export const supabase = configurado
  ? createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
