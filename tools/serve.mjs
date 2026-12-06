#!/usr/bin/env node
/**
 * serve.mjs — servidor estático local, sin dependencias (Node 18+).
 *
 *   node tools/serve.mjs [puerto]        (por defecto 8080; también vale PORT=…)
 *   HOST=0.0.0.0 node tools/serve.mjs    (para probar desde el móvil en la misma red)
 *
 * Hace falta porque el visor publicado SIN incrustar carga models/ y music/ con fetch, y eso no funciona con file://.
 * Soporta peticiones Range (el <audio> las usa), ETag/304 y el tipo MIME correcto. Solo escucha en 127.0.0.1 salvo que pongas HOST.
 */
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = +(process.argv[2] || process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.zip': 'application/zip', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.woff2': 'font/woff2',
};

export function handler(req, res) {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = resolve(join(ROOT, normalize(p)));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end('403'); return; }
    let st;
    try { st = statSync(file); } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('404'); return; }
    if (st.isDirectory()) { res.writeHead(301, { Location: p + '/' }).end(); return; }
    const etag = '"' + st.size + '-' + Math.floor(st.mtimeMs) + '"';
    const h = {
      'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes', ETag: etag, 'Cache-Control': 'no-cache',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h).end(); return; }
    const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (rg && (rg[1] !== '' || rg[2] !== '')) {
      let s, e;
      if (rg[1] === '') { s = Math.max(0, st.size - +rg[2]); e = st.size - 1; } else { s = +rg[1]; e = rg[2] === '' ? st.size - 1 : Math.min(+rg[2], st.size - 1); }
      if (s >= st.size || s > e) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }).end(); return; }
      res.writeHead(206, { ...h, 'Content-Range': `bytes ${s}-${e}/${st.size}`, 'Content-Length': e - s + 1 });
      if (req.method === 'HEAD') { res.end(); return; }
      createReadStream(file, { start: s, end: e }).pipe(res); return;
    }
    res.writeHead(200, { ...h, 'Content-Length': st.size });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file).pipe(res);
  } catch { res.writeHead(400).end('400'); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer(handler).listen(PORT, HOST, () => {
    console.log(`Visor: http://localhost:${PORT}/index.html\nPanel: http://localhost:${PORT}/admin.html   (Ctrl+C para parar)`);
  });
}
