// Service worker: deixa o app funcionar offline. Aumente VERSAO a cada publicação para os celulares atualizarem.
const VERSAO = "v1.2.0";
const CACHE = "report-qualidade-" + VERSAO;
const ARQUIVOS = [
  "./", "./index.html", "./style.css", "./app.js", "./manifest.json", "./config.json",
  "./lib/jspdf.umd.min.js", "./lib/jszip.min.js", "./assets/logo_apia.png", "./assets/icon-192.png", "./assets/icon-512.png",
  "./fonts/FiraSans-Regular.ttf", "./fonts/FiraSans-SemiBold.ttf", "./fonts/FiraSans-Bold.ttf", "./fonts/FiraSans-ExtraBold.ttf",
  "./fonts/FiraSans-BoldItalic.ttf", "./fonts/FiraSans-ExtraBoldItalic.ttf", "./fonts/FiraSans-Italic.ttf"
];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(ARQUIVOS.map(u => fetch(u, { cache: 'reload' }).then(r => { if (!r.ok) throw new Error(u); return c.put(u, r); })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("report-qualidade-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.endsWith("config.json")) {            // rede primeiro: mudanças na lista de técnicos chegam logo; offline usa o cache
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
