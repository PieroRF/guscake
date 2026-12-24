/* =====================================================================
   ADMINISTRACIÓN GUSCAKE · service worker
   Solo muestra las notificaciones de entregas y abre el panel al tocarlas.
   (No guarda páginas en caché: el panel siempre se carga fresco.)
   ===================================================================== */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "GusCake", {
    body: d.body || "",
    icon: "/img/apple-touch-icon.png",
    badge: "/img/icon-192.png",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || "/administracion/#/pedidos" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/administracion/", self.location.origin).href;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const v of ventanas) {
      if (v.url.indexOf("/administracion/") !== -1) {
        try { await v.navigate(url); } catch (err) { /* otra pestaña */ }
        return v.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
