-- Spazio Beauty & Nails · 5 Endurecimiento según el Security Advisor de Supabase

-- Las funciones de trigger no deben poder llamarse por la API (/rest/v1/rpc).
-- Supabase concede EXECUTE por defecto a anon y authenticated; se quita de forma explícita.
revoke all on function audit_row() from public, anon, authenticated;
revoke all on function handle_new_user() from public, anon, authenticated;
revoke all on function stamp_whatsapp_opt_in() from public, anon, authenticated;

-- search_path fijo en todas las funciones.
alter function stamp_whatsapp_opt_in() set search_path = public;

-- La extensión sale del esquema expuesto por la API. La restricción de exclusión
-- guarda la referencia interna al operador, así que sigue funcionando igual.
create schema if not exists extensions;
alter extension btree_gist set schema extensions;
