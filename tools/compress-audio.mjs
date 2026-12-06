#!/usr/bin/env node
/**
 * compress-audio.mjs — baja el peso de los .mp3 de music/ re-codificándolos a una tasa razonable para web.
 *
 *   node tools/compress-audio.mjs                 todos los .mp3 de music/ (160 kbps)
 *   node tools/compress-audio.mjs --kbps 128      otra tasa
 *   node tools/compress-audio.mjs music/a.mp3     archivos concretos
 *
 * Requiere ffmpeg y ffprobe en el PATH. Mantiene el nombre del archivo (la config del visor lo referencia),
 * las etiquetas ID3 y la carátula, y solo reemplaza el original si el resultado pesa menos. Salta lo que ya está por debajo de la tasa pedida.
 */
import { readdirSync, statSync, renameSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const ki = args.indexOf('--kbps');
const KBPS = ki >= 0 ? +args.splice(ki, 2)[1] : 160;
if (!(KBPS >= 32 && KBPS <= 320)) { console.error('--kbps debe estar entre 32 y 320'); process.exit(1); }

const run = (cmd, a) => spawnSync(cmd, a, { encoding: 'utf8' });
if (run('ffmpeg', ['-version']).error || run('ffprobe', ['-version']).error) { console.error('Hace falta ffmpeg (y ffprobe) instalado y en el PATH.'); process.exit(1); }

const files = args.length ? args : (existsSync(join(ROOT, 'music')) ? readdirSync(join(ROOT, 'music')).filter((f) => /\.mp3$/i.test(f)).map((f) => join(ROOT, 'music', f)) : []);
if (!files.length) { console.log('No hay .mp3 que procesar.'); process.exit(0); }

const probe = (f, e) => run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', e, '-of', 'default=nw=1:nk=1', f]).stdout.trim();
let saved = 0;
for (const f of files) {
  if (!/\.mp3$/i.test(f)) { console.log('· ' + f + ': solo se procesan .mp3 (cambiar de formato rompería el nombre en la config)'); continue; }
  const before = statSync(f).size, br = +probe(f, 'stream=bit_rate') || +probe(f, 'format=bit_rate') || 0, dur = +probe(f, 'format=duration') || 0;
  if (br && br <= KBPS * 1000 * 1.15) { console.log('· ' + f + ': ya está a ' + Math.round(br / 1000) + ' kbps, se deja igual'); continue; }
  const tmp = f + '.tmp.mp3';
  const r = run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-map', '0:a:0', '-map', '0:v?', '-map_metadata', '0', '-c:v', 'copy', '-c:a', 'libmp3lame', '-b:a', KBPS + 'k', '-id3v2_version', '3', '-f', 'mp3', tmp]);
  if (r.status !== 0 || !existsSync(tmp)) { console.error('✗ ' + f + ': ' + r.stderr); rmSync(tmp, { force: true }); continue; }
  const after = statSync(tmp).size, dur2 = +probe(tmp, 'format=duration') || 0;
  if (after >= before || Math.abs(dur2 - dur) > 0.5) { console.log('· ' + f + ': sin mejora (o duración distinta), se conserva el original'); rmSync(tmp, { force: true }); continue; }
  renameSync(tmp, f); saved += before - after;
  console.log(`✓ ${f}: ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(1)} MB (${Math.round(br / 1000)} → ${KBPS} kbps, duración ${dur.toFixed(2)} s → ${dur2.toFixed(2)} s)`);
}
if (saved) console.log('Ahorro total: ' + (saved / 1048576).toFixed(1) + ' MB');
