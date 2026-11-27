// Minimální service worker pro PWA: poslední úspěšná odpověď souhrnu a stránky se vrátí při výpadku sítě.
const CACHE = "somnoflow-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  const cacheable = req.method === "GET" && url.origin === self.location.origin &&
    (req.mode === "navigate" || url.pathname.startsWith("/_next/static/") || /^\/api\/v1\/patient-app\/[^/]+\/summary$/.test(url.pathname));
  if (!cacheable) return;
  event.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || Response.error())),
  );
});
