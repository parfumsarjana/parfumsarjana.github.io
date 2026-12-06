// Service worker PARFUM SARJANA POS
// Ubah VERSION setiap kali aset diperbarui agar cache lama dibuang.
const VERSION = "ps-v18";
const SHELL = ["./", "./index.html", "./config.js", "./logic.js", "./manifest.json", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // Firebase / Google dibiarkan langsung ke jaringan

  // Halaman: ambil dari jaringan dulu (selalu versi terbaru), cadangan dari cache
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put("./index.html", cp)); } return r; })
      .catch(() => caches.match("./index.html").then(r => r || new Response("<h2 style='font-family:sans-serif;padding:24px'>Tidak ada internet. Sambungkan lalu muat ulang.</h2>", { headers: { "Content-Type": "text/html; charset=utf-8" } }))));
    return;
  }

  // Script & manifest (.js / .json): ambil dari jaringan dulu agar selalu sinkron dengan index.html
  if (/\.(m?js|json)$/i.test(url.pathname)) {
    e.respondWith(
      fetch(req).then(r => {
        if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); }
        return r;
      }).catch(() => caches.match(req).then(hit => hit || new Response("", { status: 504, statusText: "Offline" })))
    );
    return;
  }

  // File statis (ikon, gambar): cache dulu, perbarui di belakang
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); }
      return r;
    }).catch(() => hit || new Response("", { status: 504, statusText: "Offline" }));
    return hit || net;
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const data = (e.notification && e.notification.data) || {};
  const notifId = data.id || "";
  const targetUrl = "./?tab=notifikasi";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if (new URL(client.url).origin === location.origin) {
          client.postMessage({ type: "OPEN_NOTIF", notifId });
          if ("focus" in client) return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

