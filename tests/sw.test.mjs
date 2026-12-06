import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SW = readFileSync(process.env.SW_PATH || join(dirname(fileURLToPath(import.meta.url)), '..', 'sw.js'), 'utf8');
const ORIGIN = 'https://example.com', BASE = ORIGIN + '/app/';

/** Cache API mínima en memoria (como la real, no admite guardar respuestas 206). */
function makeCaches() {
  const store = new Map();
  const keyOf = (r) => (typeof r === 'string' ? r : r.url);
  const open = async (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name);
    return {
      match: async (r) => { const v = m.get(keyOf(r)); return v ? v.clone() : undefined; },
      put: async (r, res) => { if (res.status === 206) throw new TypeError('206 no se puede guardar'); m.set(keyOf(r), res.clone()); },
      addAll: async (urls) => { for (const u of urls) m.set(new URL(u, BASE + 'sw.js').href, new Response('shell:' + u)); },
      delete: async (r) => m.delete(keyOf(r)),
    };
  };
  return { store, open, keys: async () => [...store.keys()], delete: async (n) => store.delete(n) };
}

/** Carga sw.js en un contexto aislado con eventos y red simulados. */
function boot() {
  const listeners = {}, calls = [];
  const state = { online: true, files: {} }; // files: url → {body, type, etag}
  const caches = makeCaches();
  const fakeFetch = async (reqOrUrl, init = {}) => {
    const url = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
    const method = init.method || (typeof reqOrUrl === 'string' ? 'GET' : reqOrUrl.method);
    calls.push(method + ' ' + url);
    if (!state.online) throw new TypeError('offline');
    const f = state.files[url];
    if (!f) return new Response('nf', { status: 404 });
    const h = { 'Content-Type': f.type || 'text/plain', 'Content-Length': String(f.body.length) };
    if (f.etag) h.ETag = f.etag;
    return new Response(method === 'HEAD' ? null : f.body, { status: 200, headers: h });
  };
  const self_ = { location: new URL(BASE + 'sw.js'), addEventListener: (t, fn) => { listeners[t] = fn; }, skipWaiting() {}, clients: { claim: async () => {} } };
  vm.runInNewContext(SW, { self: self_, caches, fetch: fakeFetch, Response, Request, URL, Promise, Set, Map, TypeError, decodeURIComponent, console });
  const ev = (type, extra) => {
    const e = { waits: [], waitUntil(p) { this.waits.push(p); }, respondWith(p) { this.resp = Promise.resolve(p); }, ...extra };
    listeners[type](e);
    return e;
  };
  const req = (path, { mode = 'cors', headers = {}, method = 'GET' } = {}) => {
    const url = path.startsWith('http') ? path : BASE + path;
    const r = new Request(url, { method, headers });
    return mode === 'navigate' ? { url: r.url, method, mode, headers: r.headers } : r; // Request de Node no admite mode:'navigate'
  };
  const fetchEv = async (r) => { const e = ev('fetch', { request: r }); const res = e.resp ? await e.resp : null; await Promise.all(e.waits); return { e, res }; };
  return { state, caches, calls, ev, req, fetchEv };
}

test('instalación: guarda el shell; activación: borra cachés antiguas del visor y no toca las ajenas', async () => {
  const t = boot();
  const i = t.ev('install'); await Promise.all(i.waits);
  assert.ok((await t.caches.keys()).includes('visor3d-shell-v6'));
  await t.caches.open('visor3d-shell-v5'); await t.caches.open('otra-app');
  const a = t.ev('activate'); await Promise.all(a.waits);
  const k = await t.caches.keys();
  assert.ok(!k.includes('visor3d-shell-v5'), 'v5 debe borrarse');
  assert.ok(k.includes('otra-app'), 'cachés de otras apps no se tocan');
});

test('BUG ORIGINAL: navegar a admin.html NO se intercepta ni se guarda como index.html', async () => {
  const t = boot();
  t.state.files[BASE + 'admin.html'] = { body: 'PANEL ADMIN' };
  const { e } = await t.fetchEv(t.req('admin.html', { mode: 'navigate' }));
  assert.equal(e.resp, undefined, 'no debe llamar a respondWith');
  assert.ok(![...t.caches.store.values()].some((m) => [...m.values()].length), 'no debe guardar nada');
});

test('navegación a la raíz y a index.html: red primero, se guarda como index.html y offline se sirve', async () => {
  const t = boot();
  t.state.files[BASE] = { body: 'VISOR v1', type: 'text/html' };
  t.state.files[BASE + 'index.html'] = { body: 'VISOR v1', type: 'text/html' };
  let { res } = await t.fetchEv(t.req('', { mode: 'navigate' }));
  assert.equal(await res.text(), 'VISOR v1');
  t.state.files[BASE] = { body: 'VISOR v2', type: 'text/html' };
  ({ res } = await t.fetchEv(t.req('', { mode: 'navigate' })));
  assert.equal(await res.text(), 'VISOR v2', 'con red se sirve lo último');
  t.state.online = false;
  ({ res } = await t.fetchEv(t.req('index.html', { mode: 'navigate' })));
  assert.equal(await res.text(), 'VISOR v2', 'sin red: la última copia, también desde /index.html');
});

test('three.js del CDN: caché primero (la 2.ª vez no sale a la red) y funciona sin conexión; otros CDN no se tocan', async () => {
  const t = boot();
  const u = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
  t.state.files[u] = { body: 'export default 1', type: 'text/javascript' };
  await t.fetchEv(t.req(u));
  const n = t.calls.length;
  const { res } = await t.fetchEv(t.req(u));
  assert.equal(await res.text(), 'export default 1');
  assert.equal(t.calls.length, n, 'sin segunda petición de red');
  const { e } = await t.fetchEv(t.req('https://cdn.example.org/lib.js'));
  assert.equal(e.resp, undefined);
  const { e: e2 } = await t.fetchEv(t.req('https://cdn.jsdelivr.net/npm/otra-cosa@1/x.js'));
  assert.equal(e2.resp, undefined, 'solo three@ del CDN');
});

test('modelos: red primero y copia sin conexión', async () => {
  const t = boot();
  const u = BASE + 'models/Chica.zip';
  t.state.files[u] = { body: 'ZIPDATA' };
  await t.fetchEv(t.req('models/Chica.zip'));
  t.state.online = false;
  const { res } = await t.fetchEv(t.req('models/Chica.zip'));
  assert.equal(await res.text(), 'ZIPDATA');
});

test('música: petición completa se guarda; Range desde caché devuelve 206 con los bytes exactos', async () => {
  const t = boot();
  const u = BASE + 'music/a%20b.mp3', body = '0123456789';
  t.state.files[u] = { body, type: 'audio/mpeg', etag: '"v1"' };
  await t.fetchEv(t.req('music/a%20b.mp3')); // se guarda
  t.state.online = false;
  let { res } = await t.fetchEv(t.req('music/a%20b.mp3', { headers: { Range: 'bytes=2-5' } }));
  assert.equal(res.status, 206);
  assert.equal(await res.text(), '2345');
  assert.equal(res.headers.get('Content-Range'), 'bytes 2-5/10');
  ({ res } = await t.fetchEv(t.req('music/a%20b.mp3', { headers: { Range: 'bytes=7-' } })));
  assert.equal(await res.text(), '789');
  ({ res } = await t.fetchEv(t.req('music/a%20b.mp3', { headers: { Range: 'bytes=-3' } })));
  assert.equal(await res.text(), '789');
  ({ res } = await t.fetchEv(t.req('music/a%20b.mp3', { headers: { Range: 'bytes=0-999' } })));
  assert.equal(await res.text(), body);
  assert.equal(res.headers.get('Content-Range'), 'bytes 0-9/10');
  ({ res } = await t.fetchEv(t.req('music/a%20b.mp3', { headers: { Range: 'bytes=50-60' } })));
  assert.equal(res.status, 416);
  ({ res } = await t.fetchEv(t.req('music/a%20b.mp3')));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), body);
});

test('música: Range sin copia pasa a la red y rellena la caché en segundo plano (una sola vez)', async () => {
  const t = boot();
  const u = BASE + 'music/s.mp3';
  t.state.files[u] = { body: 'ABCDEFGH', type: 'audio/mpeg' };
  const r1 = t.req('music/s.mp3', { headers: { Range: 'bytes=0-' } });
  await Promise.all([t.fetchEv(r1), t.fetchEv(t.req('music/s.mp3', { headers: { Range: 'bytes=0-' } }))]);
  const full = t.calls.filter((c) => c === 'GET ' + u).length;
  assert.ok(full >= 2, 'una pasada por cada Range + el relleno completo');
  t.state.online = false;
  const { res } = await t.fetchEv(t.req('music/s.mp3', { headers: { Range: 'bytes=1-2' } }));
  assert.equal(await res.text(), 'BC', 'ya está en caché');
});

test('música: si el archivo cambió en el servidor (mismo nombre) se descarta la copia y se baja la nueva', async () => {
  const t = boot();
  const u = BASE + 'music/c.mp3';
  t.state.files[u] = { body: 'VIEJO', type: 'audio/mpeg', etag: '"1"' };
  await t.fetchEv(t.req('music/c.mp3'));
  t.state.files[u] = { body: 'NUEVO-MAS-LARGO', type: 'audio/mpeg', etag: '"2"' };
  await t.fetchEv(t.req('music/c.mp3')); // sirve la copia y revalida detrás
  const { res } = await t.fetchEv(t.req('music/c.mp3'));
  assert.equal(await res.text(), 'NUEVO-MAS-LARGO');
});

test('mensaje warm: guarda solo URLs del visor (modelos, música, three.js) y descarta el resto', async () => {
  const t = boot();
  const three = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';
  t.state.files[three] = { body: 'g' };
  t.state.files[BASE + 'models/m.zip'] = { body: 'm' };
  t.state.files[BASE + 'music/x.mp3'] = { body: 'x' };
  t.state.files[BASE + 'admin.html'] = { body: 'ADMIN' };
  t.state.files['https://evil.example/x.js'] = { body: 'e' };
  const e = t.ev('message', { data: { k: 'warm', urls: [three, BASE + 'models/m.zip', BASE + 'music/x.mp3', BASE + 'admin.html', 'https://evil.example/x.js', 'no-es-url'] } });
  await Promise.all(e.waits);
  t.state.online = false;
  for (const p of ['models/m.zip', 'music/x.mp3']) { const { res } = await t.fetchEv(t.req(p)); assert.ok(res.ok, p); }
  assert.ok((await t.fetchEv(t.req(three))).res.ok);
  assert.ok(!t.calls.some((c) => c.includes('admin.html') || c.includes('evil.example')), 'no debe pedir lo ajeno');
});
