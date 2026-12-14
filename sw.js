// Service worker: la app abre sin internet (las canciones sí necesitan internet).
// Cambia VERSION cada vez que subas cambios a GitHub.
const VERSION = 'icr-v2';
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'manifest.json', 'data/canciones.json',
  'js/srs.js', 'js/store.js', 'js/app.js', 'js/player.js', 'js/repaso.js', 'js/editor.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(ARCHIVOS);
    // Audios de las palabras (si alguno falta, no importa: se usa la voz del celular).
    const datos = await (await c.match('data/canciones.json')).json();
    await Promise.allSettled(Object.keys(datos.palabras).map(w => c.add('audio/' + encodeURIComponent(w) + '.mp3')));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // YouTube va directo a internet
  // Primero internet (para recibir actualizaciones), si no hay, lo guardado.
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
