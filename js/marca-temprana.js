// Se carga en el <head>, antes de pintar: si el salón cambió el logo desde el panel, oculta el logo
// de siempre hasta que js/lib/marca.js ponga el nuevo (así no se ve el viejo un instante).
try {
  if (/^marca\//.test(localStorage.getItem('spazio.logo') || '')) document.documentElement.classList.add('logo-propio');
} catch (e) {
  /* sin almacenamiento: se ve el logo de siempre y luego cambia */
}

// Presentación del logo al abrir la web (js/intro.js): cada vez que se abre o se recarga la web,
// pero no al pasar de una página a otra dentro de ella. Solo en las páginas públicas. Si el dispositivo
// pide reducir el movimiento, sale una versión suave (fundidos, sin vuelo). Se marca ya, antes de pintar,
// para que la página no se vea un instante antes de que empiece. Las pruebas automáticas la omiten.
try {
  var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
  var tipo = nav ? nav.type : 'navigate';
  var interna = false;
  try {
    interna = !!document.referrer && new URL(document.referrer).origin === location.origin;
  } catch (e) {
    interna = false;
  }
  if (!/^\/admin/.test(location.pathname) && !navigator.webdriver && (tipo === 'reload' || (tipo === 'navigate' && !interna))) {
    document.documentElement.classList.add('intro');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('intro-suave');
  }
} catch (e) {
  /* sin presentación */
}
