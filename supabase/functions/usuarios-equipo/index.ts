// Edge Function: la administración crea cuentas del equipo y les asigna una contraseña nueva.
// Solo responde a una sesión activa con rol 'admin'. La clave de servicio nunca sale de aquí.
//
//   POST { accion: 'crear', email, password, full_name, role, professional_id? }
//   POST { accion: 'clave', user_id, password }
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGENES = ['https://spazio-phi.vercel.app', 'http://localhost:4173'];
const ROLES = ['admin', 'reception', 'professional'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cors(req: Request) {
  const origen = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGENES.includes(origen) ? origen : ORIGENES[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

Deno.serve(async (req) => {
  const h = cors(req);
  const responder = (estado: number, cuerpo: unknown) =>
    new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...h, 'Content-Type': 'application/json' } });
  const fallo = (estado: number, codigo: string) => responder(estado, { error: codigo });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return fallo(405, 'metodo_invalido');

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ¿Quién llama?
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return fallo(401, 'no_autorizado');
  const { data: quien } = await admin.auth.getUser(jwt);
  if (!quien?.user) return fallo(401, 'no_autorizado');
  const { data: yo } = await admin.from('profiles').select('role, active, salon_id').eq('id', quien.user.id).single();
  if (!yo || yo.role !== 'admin' || !yo.active) return fallo(403, 'no_autorizado');

  let datos: Record<string, unknown>;
  try {
    datos = await req.json();
  } catch {
    return fallo(400, 'datos_invalidos');
  }
  const password = String(datos.password ?? '');
  if (password.length < 8 || password.length > 72) return fallo(400, 'clave_invalida');

  const auditar = (action: string, entity_id: string, diff: Record<string, unknown>) =>
    admin.from('audit_log').insert({ salon_id: yo.salon_id, actor_id: quien.user!.id, action, entity: 'profiles', entity_id, diff });

  if (datos.accion === 'clave') {
    const id = String(datos.user_id ?? '');
    if (!UUID.test(id)) return fallo(400, 'usuario_invalido');
    const { data: perfil } = await admin.from('profiles').select('id').eq('id', id).eq('salon_id', yo.salon_id).maybeSingle();
    if (!perfil) return fallo(404, 'usuario_invalido');
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    if (error) return fallo(400, 'clave_invalida');
    await auditar('user_password', id, {});
    return responder(200, { ok: true });
  }

  if (datos.accion !== 'crear') return fallo(400, 'accion_invalida');

  const email = String(datos.email ?? '').trim().toLowerCase();
  const nombre = String(datos.full_name ?? '').trim().replace(/\s+/g, ' ');
  const rol = String(datos.role ?? '');
  const proId = datos.professional_id ? String(datos.professional_id) : null;
  if (!EMAIL.test(email) || email.length > 160) return fallo(400, 'correo_invalido');
  if (nombre.length < 2 || nombre.length > 120) return fallo(400, 'nombre_invalido');
  if (!ROLES.includes(rol)) return fallo(400, 'rol_invalido');
  if (proId && (rol !== 'professional' || !UUID.test(proId))) return fallo(400, 'profesional_invalido');
  if (proId) {
    const { data: pro } = await admin.from('professionals').select('profile_id')
      .eq('id', proId).eq('salon_id', yo.salon_id).maybeSingle();
    if (!pro || pro.profile_id) return fallo(400, 'profesional_invalido');
  }

  const { data: creado, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: nombre },
  });
  if (error || !creado?.user) {
    const existe = /already|registered|exists/i.test(error?.message ?? '');
    return fallo(existe ? 409 : 400, existe ? 'correo_existente' : 'no_se_pudo_crear');
  }
  const id = creado.user.id;
  const { error: e2 } = await admin.from('profiles').update({ role: rol, full_name: nombre, active: true }).eq('id', id);
  if (e2) {
    await admin.auth.admin.deleteUser(id);
    return fallo(500, 'no_se_pudo_crear');
  }
  if (proId) await admin.from('professionals').update({ profile_id: id }).eq('id', proId);
  await auditar('user_create', id, { email, role: rol, professional_id: proId });
  return responder(201, { id });
});
