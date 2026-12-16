// Validación de formularios en el navegador: ayuda a la persona; la base de datos valida otra vez.
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function email(v) {
  const s = String(v || '').trim().toLowerCase();
  return EMAIL_RE.test(s) && s.length <= 160 ? s : null;
}

// Celular colombiano: 10 dígitos que empiezan por 3 → +57XXXXXXXXXX. Otros: 7 a 15 dígitos.
export function telefono(v) {
  let d = String(v || '').replace(/[^\d+]/g, '');
  const plus = d.startsWith('+');
  d = d.replace(/\D/g, '');
  if (!plus && d.length === 10 && d.startsWith('3')) return `+57${d}`;
  if (d.length < 7 || d.length > 15) return null;
  return plus ? `+${d}` : d;
}

export function nombre(v) {
  const s = String(v || '').replace(/\s+/g, ' ').trim();
  return s.length >= 2 && s.length <= 120 ? s : null;
}

export function clave(v) {
  const s = String(v || '');
  return s.length >= 8 && s.length <= 72 ? s : null;
}

export function marcar(input, valido) {
  input.setAttribute('aria-invalid', valido ? 'false' : 'true');
  return valido;
}
