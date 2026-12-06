import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const data = (id) => JSON.parse(html.match(new RegExp('<script id="' + id + '" type="application/json">([\\s\\S]*?)</script>'))[1]);

test('los archivos generados están al día y todo el código compila (build --check)', () => {
  const r = spawnSync(process.execPath, [join(ROOT, 'tools/build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('index.html: sin marcadores sin resolver, importmap válido y con meta/accesibilidad', () => {
  for (const mk of ['/*TITLE*/', '/*CFG*/', '/*MODELS*/', '/*ANIMS*/', '{{three}}', '{{inline:']) assert.ok(!html.includes(mk), 'queda ' + mk);
  const im = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  assert.match(im.three, /three\.module\.js$/);
  assert.ok(im['three/addons/'].endsWith('examples/jsm/'));
  assert.match(html, /<meta name="description"/);
  assert.match(html, /<canvas id="c" role="img" aria-label=/);
  assert.ok(!html.includes('id="mc"'), 'sin botones de música del espectador');
  assert.ok(!html.includes('prefers-reduced-motion'), 'no se anulan las animaciones de la letra');
  assert.match(html, /<html lang="es">/);
});

test('modelos externos: cada src de la config existe y index.html es liviano', () => {
  const cfg = data('cfg'), mdl = data('mdl');
  assert.equal(cfg.pub.embed, false);
  for (const m of cfg.models) {
    if (m.src) assert.ok(existsSync(join(ROOT, m.src)), 'falta ' + m.src);
    else assert.ok(mdl[m.id], 'modelo sin src ni datos: ' + m.id);
  }
  assert.ok(statSync(join(ROOT, 'index.html')).size < 1_000_000, 'index.html pesa demasiado');
});

test('las pistas de música apuntan a archivos que existen', () => {
  for (const t of data('cfg').music.tracks) assert.ok(existsSync(join(ROOT, 'music', t.name)), 'falta music/' + t.name);
});

test('el service worker precachea solo archivos que existen', () => {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const shell = JSON.parse(sw.match(/const SHELL = (\[.*?\]);/)[1].replace(/'/g, '"'));
  for (const f of shell) if (f !== './') assert.ok(existsSync(join(ROOT, f)), 'falta ' + f);
});

test('PMO (destino de postMessage): origen real solo en http(s); con file:// o srcdoc debe ser \'*\'', async () => {
  const { default: vm } = await import('node:vm');
  const exprs = [
    readFileSync(join(ROOT, 'viewer/template.html'), 'utf8').match(/W\.PMO=([^;]+);/)[1],
    readFileSync(join(ROOT, 'admin/js/12-preview-sync.js'), 'utf8').match(/const PMO=([^;]+);/)[1],
  ];
  const cases = [
    [{ protocol: 'file:', origin: 'file://' }, '*'],            // Chrome da 'file://' pero el iframe es 'null': era el fallo
    [{ protocol: 'file:', origin: 'null' }, '*'],
    [{ protocol: 'about:', origin: 'null' }, '*'],
    [{ protocol: 'http:', origin: 'http://localhost:8080' }, 'http://localhost:8080'],
    [{ protocol: 'https:', origin: 'https://x.github.io' }, 'https://x.github.io'],
  ];
  for (const e of exprs) for (const [location, want] of cases) assert.equal(vm.runInNewContext(e, { location }), want, e + ' con ' + JSON.stringify(location));
});
