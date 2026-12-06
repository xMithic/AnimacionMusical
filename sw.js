/* Service worker del visor 3D.
   · Solo toca lo del visor: index.html, manifest, iconos, models/, music/, vendor/ y three.js del CDN. NUNCA admin.html ni nada más
     (antes cualquier navegación se guardaba como index.html, y offline el visor podía mostrar el panel de administración).
   · index.html, manifest y modelos → «red primero»: siempre lo último si hay conexión (el navegador revalida con ETag, así que es barato); sin conexión, la copia guardada.
   · three.js (versión fijada en la URL) y vendor/ → «caché primero».
   · música → caché primero con soporte de peticiones Range (el <audio> las usa) y comprobación de que no haya cambiado en el servidor.
   · Con el visor ya cargado, la página manda sus URL con {k:'warm'} para dejarlo todo listo y que abra sin conexión desde la 2.ª visita. */
const VER = 'v6';
const SHELL_CACHE = 'visor3d-shell-' + VER;
const RUNTIME_CACHE = 'visor3d-runtime-' + VER;
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
const INDEX = new URL('./index.html', self.location).href;
const BASE = new URL('./', self.location).pathname;
const CDN = { host: 'cdn.jsdelivr.net', path: /^\/npm\/three@/ };

/** Qué hacer con una URL: 'nav' | 'shell' | 'asset' | 'media' | 'cdn' | null (no se toca). */
function kind(u, mode) {
  if (u.origin === self.location.origin) {
    if (!u.pathname.startsWith(BASE)) return null;
    const r = decodeURIComponent(u.pathname.slice(BASE.length));
    if (mode === 'navigate') return r === '' || r === 'index.html' ? 'nav' : null;
    if (r === '' || r === 'index.html' || r === 'manifest.webmanifest' || /^icons\//.test(r)) return 'shell';
    if (/^music\//.test(r)) return 'media';
    if (/^vendor\//.test(r)) return 'vendor';
    if (/^models\//.test(r)) return 'asset';
    return null;
  }
  return u.host === CDN.host && CDN.path.test(u.pathname) ? 'cdn' : null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('visor3d-') && k !== SHELL_CACHE && k !== RUNTIME_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const k = kind(new URL(req.url), req.mode);
  if (!k) return; // se deja pasar tal cual (admin.html, etc.)
  if (k === 'nav') event.respondWith(networkFirst(req, SHELL_CACHE, INDEX));
  else if (k === 'shell') event.respondWith(networkFirst(req, SHELL_CACHE, req.url));
  else if (k === 'asset') event.respondWith(networkFirst(req, RUNTIME_CACHE, req.url));
  else if (k === 'media') event.respondWith(media(event));
  else event.respondWith(cacheFirst(req)); // cdn · vendor
});

/** Red primero; si falla (sin conexión) o el servidor da un 5xx, la copia guardada. */
async function networkFirst(req, cacheName, key) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res && res.status === 200) cache.put(key, res.clone()).catch(() => {});
    else if (res && res.status >= 500) { const hit = await cache.match(key); if (hit) return hit; }
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.status === 200) cache.put(req, res.clone()).catch(() => {});
  return res;
}

/* ---- música ---- */
const filling = new Set(), checked = new Set();

async function media(event) {
  const req = event.request, url = req.url, cache = await caches.open(RUNTIME_CACHE);
  const hit = await cache.match(url);
  if (hit) {
    if (!checked.has(url)) { checked.add(url); event.waitUntil(revalidate(url)); }
    return req.headers.has('range') ? sliceRange(hit, req.headers.get('range')) : hit;
  }
  if (!req.headers.has('range')) {
    const res = await fetch(req);
    if (res && res.status === 200) cache.put(url, res.clone()).catch(() => {});
    return res;
  }
  // Petición Range sin copia: se deja pasar y, en segundo plano, se baja el archivo entero para la próxima vez
  // (la Cache API no puede guardar respuestas 206).
  event.waitUntil(fill(url));
  return fetch(req);
}

async function fill(url) {
  if (filling.has(url)) return;
  filling.add(url);
  try {
    const res = await fetch(url);
    if (res && res.status === 200) await (await caches.open(RUNTIME_CACHE)).put(url, res);
  } catch (_) { /* sin red: se reintentará en otra ocasión */ } finally { filling.delete(url); }
}

/** Si el archivo del servidor cambió (mismo nombre, otro contenido), se descarta la copia y se vuelve a bajar. */
async function revalidate(url) {
  try {
    const cache = await caches.open(RUNTIME_CACHE), old = await cache.match(url);
    if (!old) return;
    const h = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
    if (!h.ok) return;
    const ea = h.headers.get('etag'), eb = old.headers.get('etag'), la = h.headers.get('content-length'), lb = old.headers.get('content-length');
    if ((ea && eb && ea !== eb) || (la && lb && la !== lb)) { await cache.delete(url); await fill(url); }
  } catch (_) { /* sin red: se queda la copia */ }
}

/** Responde una petición Range (bytes=a-b | a- | -n) desde una respuesta completa guardada. */
async function sliceRange(res, range) {
  const buf = await res.clone().arrayBuffer(), size = buf.byteLength, ct = res.headers.get('content-type') || 'application/octet-stream';
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  if (!m || (m[1] === '' && m[2] === '')) return new Response(buf, { status: 200, headers: { 'Content-Type': ct, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
  let s, e;
  if (m[1] === '') { s = Math.max(0, size - +m[2]); e = size - 1; }
  else { s = +m[1]; e = m[2] === '' ? size - 1 : Math.min(+m[2], size - 1); }
  if (s >= size || s > e) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(buf.slice(s, e + 1), {
    status: 206, statusText: 'Partial Content',
    headers: { 'Content-Type': ct, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + s + '-' + e + '/' + size, 'Content-Length': String(e - s + 1) },
  });
}

/* ---- precalentado: la página manda las URL que usó (three.js, modelos, música) ---- */
self.addEventListener('message', (event) => {
  const d = event.data || {};
  if (d.k !== 'warm' || !Array.isArray(d.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(RUNTIME_CACHE);
    for (const raw of d.urls.slice(0, 300)) {
      let u; try { u = new URL(raw); } catch (_) { continue; }
      const k = kind(u, 'no-cors');
      if (!k || k === 'shell') continue;
      if (await cache.match(u.href)) continue;
      try {
        const res = await fetch(u.href, { mode: u.origin === self.location.origin ? 'same-origin' : 'cors' });
        if (res && res.status === 200) await cache.put(u.href, res);
      } catch (_) { /* se intentará en otra visita */ }
    }
  })());
});
