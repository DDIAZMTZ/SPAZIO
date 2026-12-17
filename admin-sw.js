// Service worker del panel (/admin). Solo muestra los avisos de reservas nuevas (en Android las páginas
// no pueden crear notificaciones por su cuenta) y, al tocarlos, abre el panel en Reservas.
// No guarda nada en caché: los datos del panel siempre vienen de la base, con la sesión de quien ingresa.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const pedido = new URL(e.notification.data?.url || '/admin#reservas', self.location.origin);
  const destino = pedido.origin === self.location.origin && pedido.pathname === '/admin' ? pedido.href : `${self.location.origin}/admin#reservas`;
  e.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const panel = ventanas.find((c) => new URL(c.url).pathname === '/admin');
      if (panel) {
        await panel.focus();
        panel.postMessage({ tipo: 'ir', hash: new URL(destino).hash });
        return;
      }
      await self.clients.openWindow(destino);
    })()
  );
});
