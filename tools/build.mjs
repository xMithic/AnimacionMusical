#!/usr/bin/env node
/**
 * build.mjs — ensambla el visor a partir de viewer/ (sin dependencias, Node 18+).
 *
 *   node tools/build.mjs           regenera los archivos generados y valida la sintaxis
 *   node tools/build.mjs --check   solo comprueba que estén al día y que el código compile (código de salida 1 si no)
 *   node tools/build.mjs --local   usa three.js desde vendor/three/ (ver `npm run vendor`) en vez del CDN
 *   node tools/build.mjs --cdn     usa three.js desde el CDN (jsDelivr)
 *
 * Sin indicador, la fuente de three.js sale de la variable THREE_SOURCE o de "visor3d.three" en package.json.
 *
 * Qué genera:
 *   1. admin/js/00-viewer-template.js  → el panel usa esta plantilla para la vista previa y para publicar.
 *   2. index.html                      → vuelve a escribir el CÓDIGO del visor y conserva tal cual
 *                                        los datos incrustados (config, modelos y animaciones).
 *
 * Los modelos, las animaciones y la configuración NO se tocan: solo se reemplaza el código del visor.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VIEWER = join(ROOT, 'viewer');
const CHECK = process.argv.includes('--check');
const THREE_VERSION = '0.170.0';

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const MODE = process.argv.includes('--local') ? 'local'
  : process.argv.includes('--cdn') ? 'cdn'
  : (process.env.THREE_SOURCE || (pkg.visor3d && pkg.visor3d.three) || 'cdn');
if (MODE !== 'local' && MODE !== 'cdn') { console.error('THREE_SOURCE debe ser "cdn" o "local".'); process.exit(1); }
if (MODE === 'local' && !existsSync(join(ROOT, 'vendor/three/build/three.module.js'))) {
  console.error('Falta vendor/three/. Ejecuta: npm install && npm run vendor');
  process.exit(1);
}
const THREE_BASE = MODE === 'local' ? 'vendor/three/' : `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/`;

/** Lee un archivo, o todos los .css/.js de una carpeta en orden alfabético (por eso el prefijo 01-, 02-…). */
function inline(rel) {
  const p = join(VIEWER, rel);
  if (statSync(p).isDirectory()) {
    return readdirSync(p)
      .filter((f) => /\.(css|js)$/.test(f))
      .sort()
      .map((f) => readFileSync(join(p, f), 'utf8'))
      .join('');
  }
  return readFileSync(p, 'utf8');
}

/** viewer/template.html con {{three}} y cada {{inline:ruta}} reemplazados. */
function buildTemplate() {
  const tpl = readFileSync(join(VIEWER, 'template.html'), 'utf8');
  return tpl
    .replace(/\{\{three\}\}/g, () => THREE_BASE)
    .replace(/\{\{inline:([^}]+)\}\}/g, (_, rel) => inline(rel.trim()));
}

/** Datos incrustados de un index.html ya publicado (texto crudo, sin reinterpretar). */
function readData(html) {
  const get = (id) => {
    const m = html.match(new RegExp('<script id="' + id + '" type="application/json">([\\s\\S]*?)<\\/script>'));
    return m ? m[1] : null;
  };
  return { cfg: get('cfg'), mdl: get('mdl'), anm: get('anm') };
}

const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function titleOf(cfgText) {
  try { return JSON.parse(cfgText).title || 'Visor 3D'; } catch { return 'Visor 3D'; }
}

/** Comprueba que el código concatenado compila (un nombre repetido entre partes, p. ej., es un error de sintaxis). */
function syntaxCheck() {
  const tmp = mkdtempSync(join(tmpdir(), 'visor3d-'));
  const adminHtml = readFileSync(join(ROOT, 'admin.html'), 'utf8');
  const adminFiles = [...adminHtml.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  const jobs = [
    ['viewer-scene.mjs', inline('js/scene')],
    ['viewer-lyrics.js', inline('js/lyrics.js')],
    ['admin.cjs', adminFiles.map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n')],
    ['sw.js', readFileSync(join(ROOT, 'sw.js'), 'utf8')],
  ];
  let bad = 0;
  for (const [name, code] of jobs) {
    const f = join(tmp, name);
    writeFileSync(f, code);
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (r.status !== 0) { console.error('✗ error de sintaxis en ' + name + '\n' + r.stderr); bad++; }
    else console.log('✓ sintaxis ' + name);
  }
  rmSync(tmp, { recursive: true, force: true });
  return bad;
}

const outputs = [];
const template = buildTemplate();

outputs.push([
  'admin/js/00-viewer-template.js',
  '/* GENERADO por tools/build.mjs a partir de viewer/. No editar a mano: edita viewer/ y ejecuta `node tools/build.mjs`. */\n' +
    'const TPL=' + JSON.stringify(template) + ';\n',
]);

const indexPath = join(ROOT, 'index.html');
if (existsSync(indexPath)) {
  const { cfg, mdl, anm } = readData(readFileSync(indexPath, 'utf8'));
  if (cfg !== null && mdl !== null && anm !== null) {
    // Funciones como reemplazo: así los "$" de los datos no se interpretan como patrones.
    outputs.push([
      'index.html',
      template
        .replace(/\/\*TITLE\*\//g, () => escHtml(titleOf(cfg)))
        .replace('/*CFG*/', () => cfg).replace('/*MODELS*/', () => mdl).replace('/*ANIMS*/', () => anm),
    ]);
  } else {
    console.warn('index.html no tiene los bloques de datos (cfg/mdl/anm): se omite. Publícalo desde admin.html.');
  }
} else {
  console.warn('No existe index.html: se omite. Publícalo desde admin.html.');
}

let stale = 0;
for (const [rel, content] of outputs) {
  const path = join(ROOT, rel);
  const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (current === content) { console.log('= ' + rel + ' (sin cambios)'); continue; }
  if (CHECK) { console.log('✗ ' + rel + ' está desactualizado'); stale++; continue; }
  writeFileSync(path, content);
  console.log('✓ ' + rel);
}
const bad = syntaxCheck();
if (CHECK && stale) console.error('\nEjecuta: node tools/build.mjs');
if (bad || (CHECK && stale)) process.exit(1);
