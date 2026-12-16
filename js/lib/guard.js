// Mejora de experiencia: la seguridad real está en RLS y en las funciones de la base de datos.
import { supabase, configurado } from './supabase.js';

export function inicioPorRol(role) {
  return role === 'client' ? '/app/cliente' : '/app/agenda';
}

export async function miPerfil() {
  if (!configurado) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;
  const { data: me } = await supabase
    .from('profiles')
    .select('id, role, full_name, phone, whatsapp_opt_in')
    .eq('id', session.user.id)
    .single();
  return me || null;
}

export async function requireRole(allowed) {
  const me = await miPerfil();
  if (!me) {
    location.replace('/reservar#acceso');
    return null;
  }
  if (!allowed.includes(me.role)) {
    location.replace(inicioPorRol(me.role));
    return null;
  }
  return me;
}

export async function salir() {
  if (configurado) await supabase.auth.signOut();
  location.replace('/');
}
