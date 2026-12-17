// Se carga en el <head>, antes de pintar: si el salón cambió el logo desde el panel, oculta el logo
// de siempre hasta que js/lib/marca.js ponga el nuevo (así no se ve el viejo un instante).
try {
  if (/^marca\//.test(localStorage.getItem('spazio.logo') || '')) document.documentElement.classList.add('logo-propio');
} catch (e) {
  /* sin almacenamiento: se ve el logo de siempre y luego cambia */
}
