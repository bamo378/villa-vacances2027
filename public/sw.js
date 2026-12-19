// Service worker : mode hors-ligne + notifications
const CACHE = "mougins-v4";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function getCode() {
  try { const r = await (await caches.open("cfg")).match("/__code"); return r ? await r.text() : ""; } catch { return ""; }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Photos : cache d'abord (elles ne changent jamais)
  if (url.pathname === "/api/photo") {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res;
    }));
    return;
  }
  // Données : réseau d'abord, dernière copie si hors-ligne
  if (url.pathname === "/api/data") {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res.ok) { const j = await res.clone().json().catch(() => null); if (j && !j.same) c.put("/api/data", res.clone()); }
        return res;
      } catch {
        const hit = await c.match("/api/data");
        if (hit) { const j = await hit.json(); j.offline = true; return new Response(JSON.stringify(j), { headers: { "content-type": "application/json" } }); }
        throw new Error("offline");
      }
    })());
    return;
  }
  if (url.pathname.startsWith("/api/")) return;
  // Fichiers du site : réseau d'abord, cache si hors-ligne
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; }
    catch { return (await c.match(req)) || (await c.match("/")) || Response.error(); }
  })());
});

// Accusé de réception (diagnostic) : le serveur sait si la notification est arrivée sur le téléphone et si elle a été affichée
async function ack(step, err) {
  try { const sub = await self.registration.pushManager.getSubscription(); if (sub) await fetch("/api/push/ack?endpoint=" + encodeURIComponent(sub.endpoint) + "&step=" + step + (err ? "&err=" + encodeURIComponent(String(err).slice(0, 80)) : "")); } catch {}
}
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    ack("recu");
    let m = { title: "Mougins 2027", body: "Du nouveau dans l'appli !" };
    try {
      const code = await getCode(); const sub = await self.registration.pushManager.getSubscription();
      const r = await fetch("/api/push/latest?c=" + encodeURIComponent(code) + (sub ? "&endpoint=" + encodeURIComponent(sub.endpoint) : ""));
      if (r.ok) m = await r.json();
    } catch {}
    // Chaque notification a sa propre étiquette (sinon Android remplace la précédente sans sonner)
    const opts = { body: m.body, icon: "/icon-192.png", badge: "/badge-96.png", data: { url: m.url || "/" }, tag: "mougins-" + (m.at || Date.now()), renotify: true, silent: false, requireInteraction: true, vibrate: [200, 100, 200, 100, 200], timestamp: m.at || Date.now() };
    try { await self.registration.showNotification(m.title, opts); ack("affiche"); }
    catch (err) { // certains navigateurs (Firefox Android…) refusent une option : on réessaie avec le strict minimum
      ack("erreur", err && err.message);
      await self.registration.showNotification(m.title, { body: m.body, icon: "/icon-192.png", data: opts.data, tag: opts.tag }); ack("affiche-simple");
    }
    // Mémorise qu'au moins une notification est arrivée sur ce téléphone (lu par l'appli au prochain lancement)
    try { await (await caches.open("cfg")).put("/__pushok", new Response(String(Date.now()))); } catch {}
    // Prévient l'appli ouverte que la notification est bien arrivée (pour le test)
    try { (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).forEach((c) => c.postMessage({ pushOk: m.at || Date.now() })); } catch {}
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (all.length) { all[0].focus(); all[0].postMessage({ open: e.notification.data?.url || "/" }); return; }
    await self.clients.openWindow(e.notification.data?.url || "/");
  })());
});
