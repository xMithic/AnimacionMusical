#!/usr/bin/env node
/**
 * vendor.mjs — copia three.js a vendor/three/ para servirlo desde tu propio sitio (sin depender del CDN).
 *
 *   npm install            (instala three@0.170.0, ver package.json)
 *   npm run vendor         (copia solo los archivos necesarios, activa "visor3d.three":"local" y reconstruye)
 *   node tools/build.mjs --cdn   (vuelve al CDN cuando quieras)
 *
 * Copia únicamente lo que el visor importa (OrbitControls, GLTFLoader, MMDLoader, TransformControls, RoomEnvironment)
 * y sus dependencias, siguiendo los `import` — no los ~30 MB de examples/jsm.
 * Opciones: --from <carpeta de three>  --out <destino>  --no-build (no toca package.json ni reconstruye)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const FROM = resolve(arg('--from') || join(ROOT, 'node_modules/three'));
const OUT = resolve(arg('--out') || join(ROOT, 'vendor/three'));
const NO_BUILD = process.argv.includes('--no-build');
const WANT = '0.170.0';

if (!existsSync(join(FROM, 'build/three.module.js'))) { console.error('No encuentro three en ' + FROM + '\nEjecuta primero: npm install'); process.exit(1); }
const ver = JSON.parse(readFileSync(join(FROM, 'package.json'), 'utf8')).version;
if (ver !== WANT && !arg('--from')) { console.error(`Se esperaba three@${WANT} y hay ${ver}. Ajusta package.json y tools/build.mjs juntos.`); process.exit(1); }

/** Raíces: lo que importa el visor (viewer/js/scene/00-imports.js). */
const imports = readFileSync(join(ROOT, 'viewer/js/scene/00-imports.js'), 'utf8');
const roots = ['build/three.module.js', ...[...imports.matchAll(/from '(three\/addons\/[^']+)'/g)].map((m) => 'examples/jsm/' + m[1].slice('three/addons/'.length))];

/** Sigue los import/export … from './x.js' relativos. */
const RX = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g;
const seen = new Set(), queue = [...roots];
while (queue.length) {
  const rel = queue.pop();
  if (seen.has(rel)) continue;
  const abs = join(FROM, rel);
  if (!existsSync(abs)) { console.error('Falta ' + rel + ' en three'); process.exit(1); }
  seen.add(rel);
  const code = readFileSync(abs, 'utf8');
  for (const m of code.matchAll(RX)) {
    const spec = m[1] || m[2];
    if (!spec.startsWith('.')) continue; // 'three' y demás se resuelven por el importmap
    queue.push(relative(FROM, resolve(dirname(abs), spec)).split('\\').join('/'));
  }
}

rmSync(OUT, { recursive: true, force: true });
for (const rel of seen) { const to = join(OUT, rel); mkdirSync(dirname(to), { recursive: true }); copyFileSync(join(FROM, rel), to); }
console.log(`✓ ${seen.size} archivos de three@${ver} en ${relative(ROOT, OUT) || OUT}`);

if (!NO_BUILD) {
  const pj = join(ROOT, 'package.json'), pkg = JSON.parse(readFileSync(pj, 'utf8'));
  pkg.visor3d = { ...(pkg.visor3d || {}), three: 'local' };
  writeFileSync(pj, JSON.stringify(pkg, null, 2) + '\n');
  const r = spawnSync(process.execPath, [join(ROOT, 'tools/build.mjs')], { stdio: 'inherit' });
  process.exit(r.status || 0);
}
