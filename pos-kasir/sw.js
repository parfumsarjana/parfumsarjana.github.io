// Service worker PARFUM SARJANA POS
// Ubah VERSION setiap kali index.html diperbarui agar cache lama dibuang.
const VERSION = "ps-v1";
const SHELL = ["./", "./index.html", "./config.js", "./manifest.json", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"];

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
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put("./index.html", cp)); return r; })
      .catch(() => caches.match("./index.html").then(r => r || new Response("<h2 style='font-family:sans-serif;padding:24px'>Tidak ada internet. Sambungkan lalu muat ulang.</h2>", { headers: { "Content-Type": "text/html; charset=utf-8" } }))));
    return;
  }
  // File statis (ikon, config, manifest): cache dulu, perbarui di belakang
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
