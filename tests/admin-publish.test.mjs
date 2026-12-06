import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => readFileSync(join(ROOT, f), 'utf8');

/* ---- carpeta falsa (File System Access API) ---- */
class FFile {
  constructor(name) { this.name = name; this.kind = 'file'; this.data = Buffer.alloc(0); }
  async createWritable() { const f = this; return { async write(d) { f.data = Buffer.from(typeof d === 'string' ? d : d); }, async close() {} }; }
  async getFile() { const d = this.data; return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), text: async () => d.toString('utf8') }; }
}
class FDir {
  constructor(name) { this.name = name; this.kind = 'directory'; this.m = new Map(); }
  async getDirectoryHandle(n, o) { let d = this.m.get(n); if (!d) { if (o && o.create) { d = new FDir(n); this.m.set(n, d); } else throw new Error('NotFound ' + n); } return d; }
  async getFileHandle(n, o) { let f = this.m.get(n); if (!f) { if (o && o.create) { f = new FFile(n); this.m.set(n, f); } else throw new Error('NotFound ' + n); } return f; }
}

/** Contexto con el código REAL del panel (02-state, 03-model-import, 13-folder-models, 15-publish) y solo lo mínimo simulado. */
function boot() {
  const downloads = [];
  const ctx = {
    window: {}, console, TextEncoder, TextDecoder, atob, btoa, Uint8Array, Int16Array, Float32Array, DataView, URL, Blob,
    $: () => ({}), render() {}, alert() {}, confirm: () => true,
    fixLrc: (x) => x, autoLyrics: async () => {}, noLyr: () => [], prepNeeded: async () => {}, writeMusic: async () => 0,
    previewDoc: () => '', mUrl: {}, audioBlobs: {}, TAGS: { read: async () => ({}) }, coverUrl: async () => '', libSent: new Set(), libVer: 0, ENT: {},
    document: { createElement: () => ({ click() {} }) },
    fetch: async () => ({ ok: false }),
  };
  vm.createContext(ctx);
  vm.runInContext(src('admin/js/00-viewer-template.js'), ctx); // define TPL (const global del contexto)
  for (const f of ['admin/js/02-state.js', 'admin/js/03-model-import.js', 'admin/js/13-folder-models.js', 'admin/js/15-publish.js']) vm.runInContext(src(f), ctx, { filename: f });
  ctx.dl = (html) => downloads.push(html); // sobrescribe la descarga real
  const run = (code) => vm.runInContext(code, ctx);
  return { ctx, run, downloads };
}
const zipBuf = (n = 64) => { const u = new Uint8Array(n); u.set([0x50, 0x4b, 3, 4]); for (let i = 4; i < n; i++) u[i] = i * 7; return u.buffer; };
const glbBuf = () => { const u = new Uint8Array(32); u.set([0x67, 0x6c, 0x54, 0x46]); return u.buffer; };
const model = (id, file) => ({ id, name: file, file, visible: true, pos: [0, 0, 0], rot: [0, 0, 0], s: 1, anim: '', loop: true, speed: 1, outline: {} });
const parse = (html, id) => JSON.parse(html.match(new RegExp('<script id="' + id + '" type="application/json">([\\s\\S]*?)</script>'))[1]);

test('publicar SIN incrustar: el .zip va a models/ intacto y index.html solo guarda la ruta (y pesa poco)', async () => {
  const { ctx, run } = boot(), dir = new FDir('proyecto'), Z = zipBuf(5000);
  ctx.dir = dir; ctx.Z = Z;
  run("dir=globalThis.dir;st.models=[" + JSON.stringify(model('m1', 'Chica.zip')) + "];bufs.m1=globalThis.Z;files=['Chica.zip'];st.pub.embed=false");
  await run('pub()');
  assert.match(run('msg'), /^✅/);
  const html = (await (await dir.getFileHandle('index.html')).getFile()).text ? await (await (await dir.getFileHandle('index.html')).getFile()).text() : '';
  const cfg = parse(html, 'cfg');
  assert.equal(cfg.models[0].src, 'models/Chica.zip');
  assert.deepEqual(parse(html, 'mdl'), {}, 'sin modelos incrustados');
  assert.ok(html.length < 200000, 'index.html liviano: ' + html.length);
  const out = Buffer.from(await (await (await (await dir.getDirectoryHandle('models')).getFileHandle('Chica.zip')).getFile()).arrayBuffer());
  assert.deepEqual(out, Buffer.from(Z), 'el zip se copia byte a byte');
});

test('publicar incrustando: va todo en index.html y no se crea models/', async () => {
  const { ctx, run } = boot(), dir = new FDir('p'), Z = zipBuf();
  ctx.dir = dir; ctx.Z = Z;
  run("dir=globalThis.dir;st.models=[" + JSON.stringify(model('m1', 'Chica.zip')) + "];bufs.m1=globalThis.Z;files=['Chica.zip'];st.pub.embed=true");
  await run('pub()');
  const html = await (await dir.getFileHandle('index.html')).getFile().then((f) => f.text());
  assert.ok(parse(html, 'mdl').m1.length > 10);
  assert.equal(parse(html, 'cfg').models[0].src, undefined);
  await assert.rejects(dir.getDirectoryHandle('models'));
});

test('un .glb que ya está en la carpeta se publica apuntando a él (sin copiar)', async () => {
  const { ctx, run } = boot(), dir = new FDir('p');
  ctx.dir = dir; ctx.G = glbBuf();
  run("dir=globalThis.dir;st.models=[" + JSON.stringify(model('m1', 'robot.glb')) + "];bufs.m1=globalThis.G;files=['robot.glb'];st.pub.embed=false");
  await run('pub()');
  const html = await (await dir.getFileHandle('index.html')).getFile().then((f) => f.text());
  assert.equal(parse(html, 'cfg').models[0].src, 'robot.glb');
  await assert.rejects(dir.getDirectoryHandle('models'));
});

test('nombres de salida: sin repetir, sin acentos/símbolos raros y con la extensión real del contenido', async () => {
  const { ctx, run } = boot(), dir = new FDir('p');
  ctx.dir = dir; ctx.Z = zipBuf(); ctx.G = glbBuf();
  const ms = [model('a', 'Chica.zip'), model('b', 'otro/Chica.zip'), model('c', 'キャラ.zip'), model('d', 'Ñandú café.pmx'), model('e', 'cuerpo.glb')];
  run("dir=globalThis.dir;st.models=" + JSON.stringify(ms) + ";['a','b','c','d'].forEach(k=>bufs[k]=globalThis.Z);bufs.e=globalThis.G;files=[];st.pub.embed=false");
  await run('pub()');
  const cfg = parse(await (await dir.getFileHandle('index.html')).getFile().then((f) => f.text()), 'cfg');
  assert.deepEqual(cfg.models.map((m) => m.src), ['models/Chica.zip', 'models/Chica-2.zip', 'models/modelo.zip', 'models/Nandu_cafe.zip', 'models/cuerpo.glb']);
  assert.equal(new Set(cfg.models.map((m) => m.src)).size, 5);
});

test('sin carpeta elegida: se descarga con modelos incrustados y se avisa', async () => {
  const { ctx, run, downloads } = boot();
  ctx.Z = zipBuf();
  run("dir=null;st.models=[" + JSON.stringify(model('m1', 'Chica.zip')) + "];bufs.m1=globalThis.Z;files=[];st.pub.embed=false");
  await run('pub()');
  assert.equal(downloads.length, 1);
  assert.ok(parse(downloads[0], 'mdl').m1);
  assert.match(run('msg'), /incrustados/);
});

test('título: va a <title> y og:title escapado, sin dejar marcadores', () => {
  const { run } = boot();
  const html = run("st.title='Baile & <Fiesta>';st.models=[];build(true)");
  assert.ok(!html.includes('/*TITLE*/'));
  assert.equal((html.match(/Baile &amp; &lt;Fiesta>/g) || []).length, 2, '<title> y og:title');
  assert.ok(!html.includes('/*CFG*/') && !html.includes('/*MODELS*/') && !html.includes('/*ANIMS*/'));
});

test('reabrir un index.html sin incrustar: recupera el modelo desde models/ (con carpeta, sin escanear)', async () => {
  const { ctx, run } = boot(), dir = new FDir('p'), Z = zipBuf(777);
  ctx.dir = dir; ctx.Z = Z;
  run("dir=globalThis.dir;st.models=[" + JSON.stringify(model('m1', 'Chica.zip')) + "];bufs.m1=globalThis.Z;files=['Chica.zip'];st.pub.embed=false");
  await run('pub()');
  const html = await (await dir.getFileHandle('index.html')).getFile().then((f) => f.text());
  run("bufs={};st.models=[];ENT={}");
  ctx.html = html;
  await run('loadHtml(globalThis.html)');
  assert.equal(run('st.models.length'), 1, 'el modelo NO debe perderse al reabrir');
  assert.equal(run('st.models[0].file'), 'models/Chica.zip');
  const back = Buffer.from(run('bufs[st.models[0].id]'));
  assert.deepEqual(back, Buffer.from(Z));
  assert.equal(run('msg'), '');
});

test('reabrir: si el modelo no está en ninguna parte, se omite y se avisa (no rompe)', async () => {
  const { ctx, run } = boot(), dir = new FDir('p');
  ctx.dir = dir; ctx.Z = zipBuf();
  run("dir=globalThis.dir;st.models=[" + JSON.stringify(model('m1', 'Chica.zip')) + "];bufs.m1=globalThis.Z;files=[];st.pub.embed=false");
  await run('pub()');
  const html = await (await dir.getFileHandle('index.html')).getFile().then((f) => f.text());
  run('dir=null;bufs={};st.models=[];ENT={}'); // sin carpeta, sin servidor: el modelo no existe en ninguna parte
  ctx.html = html;
  await run('loadHtml(globalThis.html)');
  assert.equal(run('st.models.length'), 0);
  assert.match(run('msg'), /1 modelo/);
});

test('reabrir sin carpeta pero servido por http: se descarga models/… con fetch relativo', async () => {
  const { ctx, run } = boot(), dir = new FDir('p'), Z = zipBuf(300);
  ctx.dir = dir; ctx.Z = Z;
  run("dir=globalThis.dir;st.models=[" + JSON.stringify(model('m1', 'Chica.zip')) + "];bufs.m1=globalThis.Z;files=[];st.pub.embed=false");
  await run('pub()');
  const html = await (await dir.getFileHandle('index.html')).getFile().then((f) => f.text());
  ctx.fetch = async (u) => ({ ok: u === 'models/Chica.zip', arrayBuffer: async () => Z });
  run('dir=null;bufs={};st.models=[];ENT={}');
  ctx.html = html;
  await run('loadHtml(globalThis.html)');
  assert.equal(run('st.models.length'), 1);
});
