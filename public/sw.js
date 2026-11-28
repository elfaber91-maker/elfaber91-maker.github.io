// Service worker: permite instalar la app, abrirla sin conexión y recibir avisos push.
importScripts("firebase-config.js");

const CACHE = "calendario-" + (self.APP_VERSION || "v1");
const SHELL = ["./", "index.html", "app.js", "firebase-config.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("calendario-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Primero la red; si no hay conexión, la copia guardada.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});

// ---- Avisos push (solo si Firebase está configurado) ----
const cfg = self.FIREBASE_CONFIG || {};
if (cfg.apiKey && cfg.apiKey !== "PEGAR_AQUI") {
  importScripts(
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js"
  );
  firebase.initializeApp(cfg);
  firebase.messaging().onBackgroundMessage(payload => {
    const d = payload.data || {};
    self.registration.showNotification(d.title || "Calendario Escolar", {
      body: d.body || "",
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png",
      tag: d.tag || undefined,
      data: { url: d.url || "./" }
    });
  });
}

// Mensajes desde la propia app (modo demostración).
self.addEventListener("message", e => {
  if (e.data && e.data.type === "demo-notify") {
    self.registration.showNotification(e.data.title, { body: e.data.body, icon: "icons/icon-192.png", data: { url: "./" } });
  }
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) { if ("focus" in c) { c.navigate(target); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
