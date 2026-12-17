// Se carga en el <head>, antes de pintar: si el salón cambió el logo desde el panel, oculta el logo
// de siempre hasta que js/lib/marca.js ponga el nuevo (así no se ve el viejo un instante).
try {
  if (/^marca\//.test(localStorage.getItem('spazio.logo') || '')) document.documentElement.classList.add('logo-propio');
} catch (e) {
  /* sin almacenamiento: se ve el logo de siempre y luego cambia */
}

// Presentación del logo al abrir la web (js/intro.js): una vez por visita, solo en las páginas públicas
// y nunca si la persona pidió reducir el movimiento. Se marca ya, antes de pintar, para que no se vea
// la página un instante antes de que empiece.
try {
  if (
    !/^\/admin/.test(location.pathname) &&
    !sessionStorage.getItem('spazio.intro') &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    sessionStorage.setItem('spazio.intro', '1');
    document.documentElement.classList.add('intro');
  }
} catch (e) {
  /* sin almacenamiento de sesión: sin presentación */
}
