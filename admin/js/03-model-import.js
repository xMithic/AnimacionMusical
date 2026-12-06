/* Importar modelos — conversión .gltf/.zip → .glb, lector de ZIP, acceso a carpetas y empaquetado nativo de .pmx/.pmd (sin conversión) */
async function gltfToGlb(text,get){const j=JSON.parse(text);
const load=async u=>{if(u.startsWith('data:'))return Uint8Array.from(atob(u.slice(u.indexOf(',')+1)),c=>c.charCodeAt(0));const b=await get(decodeURIComponent(u));if(!b)throw new Error('Falta el archivo: '+u);return b};
const parts=[];let off=0;const add=b=>{const o=off;parts.push(b);off+=b.length;const pad=(4-off%4)%4;if(pad){parts.push(new Uint8Array(pad));off+=pad}return o};
const bo=[];for(const b of j.buffers||[])bo.push(add(await load(b.uri)));
j.bufferViews=j.bufferViews||[];j.bufferViews.forEach(v=>{v.byteOffset=(v.byteOffset||0)+bo[v.buffer];v.buffer=0});
for(const im of j.images||[])if(im.uri){const mime=im.uri.startsWith('data:')?im.uri.slice(5,im.uri.indexOf(';')):/\.jpe?g$/i.test(im.uri)?'image/jpeg':'image/png',b=await load(im.uri);
  im.bufferView=j.bufferViews.push({buffer:0,byteOffset:add(b),byteLength:b.length})-1;im.mimeType=mime;delete im.uri}
const X='KHR_materials_pbrSpecularGlossiness';
for(const m of j.materials||[]){const s=m.extensions&&m.extensions[X];if(!s)continue;
  m.pbrMetallicRoughness={baseColorFactor:s.diffuseFactor||[1,1,1,1],metallicFactor:0,roughnessFactor:1-(s.glossinessFactor==null?1:s.glossinessFactor)};
  if(s.diffuseTexture)m.pbrMetallicRoughness.baseColorTexture=s.diffuseTexture;
  delete m.extensions[X];if(!Object.keys(m.extensions).length)delete m.extensions}
for(const k of['extensionsUsed','extensionsRequired'])if(j[k]){j[k]=j[k].filter(x=>x!==X);if(!j[k].length)delete j[k]}
j.buffers=[{byteLength:off}];
const js=new TextEncoder().encode(JSON.stringify(j)),jl=Math.ceil(js.length/4)*4,total=28+jl+off,out=new Uint8Array(total),dv=new DataView(out.buffer);
dv.setUint32(0,0x46546C67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);dv.setUint32(12,jl,true);dv.setUint32(16,0x4E4F534A,true);out.set(js,20);out.fill(32,20+js.length,20+jl);
dv.setUint32(20+jl,off,true);dv.setUint32(24+jl,0x004E4942,true);let p=28+jl;for(const x of parts){out.set(x,p);p+=x.length}return out.buffer}
async function unzip(ab){const dv=new DataView(ab),u=new Uint8Array(ab);let e=ab.byteLength-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw new Error('ZIP inválido');
const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const m={};
for(let i=0;i<n;i++){const meth=dv.getUint16(p+10,true),cs=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true),name=new TextDecoder().decode(u.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
  if(name.endsWith('/'))continue;
  m[name]=async()=>{const s=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true),d=u.subarray(s,s+cs);if(meth===0)return d;
    return new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())}}
return m}
async function zipToGlb(ab){const m=await unzip(ab),ns=Object.keys(m).filter(n=>/\.(gltf|glb)$/i.test(n)&&!n.startsWith('__MACOSX')).sort((a,b)=>a.split('/').length-b.split('/').length);
if(!ns.length){if(Object.keys(m).some(n=>/\.(pmx|pmd)$/i.test(n)&&!n.startsWith('__MACOSX')))return ab; /* ZIP con un modelo MMD: se usa tal cual, el visor lo abre con MMDLoader */
throw new Error('El ZIP no contiene .gltf, .glb ni .pmx')}const n=ns[0],b=await m[n]();
if(/\.glb$/i.test(n))return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const base=n.includes('/')?n.slice(0,n.lastIndexOf('/')+1):'';
return gltfToGlb(new TextDecoder().decode(b),async u=>{const k=norm(base+u);return m[k]?m[k]():null})}
async function dirGet(d,path){const s=norm(path).split('/');try{for(const x of s.slice(0,-1))d=await d.getDirectoryHandle(x);return new Uint8Array(await(await(await d.getFileHandle(s[s.length-1])).getFile()).arrayBuffer())}catch(e){return null}}
async function fhToGlb(fh,d){const f=await fh.getFile();if(/\.glb$/i.test(fh.name))return f.arrayBuffer();if(/\.zip$/i.test(fh.name))return zipToGlb(await f.arrayBuffer());if(/\.(pmx|pmd)$/i.test(fh.name))return pmxPack(await f.arrayBuffer(),async u=>await dirGet(d,u)||await texFind(u),fh.name);return gltfToGlb(await f.text(),u=>dirGet(d,u))}
function meta(ab){try{const l=new DataView(ab).getUint32(12,true);return JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,l))).asset.extras||{}}catch(e){return{}}}

/* ---- .pmx / .pmd nativos ----
   El modelo NO se convierte: se conservan los bytes del .pmx tal cual. Como el .pmx referencia sus texturas por ruta relativa,
   las que existan en la carpeta se guardan junto a él en un ZIP sin comprimir (ZIP «store»); el visor lo abre con MMDLoader. */
const crcT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=u=>{let c=-1;for(let i=0;i<u.length;i++)c=crcT[(c^u[i])&255]^(c>>>8);return(c^-1)>>>0};
function zipStore(es){const te=new TextEncoder(),L=[],C=[];let off=0,cdl=0;
  for(const[n,d]of es){const nb=te.encode(n),c=crc32(d),h=new DataView(new ArrayBuffer(30)),g=new DataView(new ArrayBuffer(46));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(12,0x21,true);h.setUint32(14,c,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nb.length,true);
    g.setUint32(0,0x02014b50,true);g.setUint16(4,20,true);g.setUint16(6,20,true);g.setUint16(8,0x0800,true);g.setUint16(14,0x21,true);g.setUint32(16,c,true);g.setUint32(20,d.length,true);g.setUint32(24,d.length,true);g.setUint16(28,nb.length,true);g.setUint32(42,off,true);
    L.push(new Uint8Array(h.buffer),nb,d);C.push(new Uint8Array(g.buffer),nb);off+=30+nb.length+d.length;cdl+=46+nb.length}
  const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,es.length,true);e.setUint16(10,es.length,true);e.setUint32(12,cdl,true);e.setUint32(16,off,true);
  const out=new Uint8Array(off+cdl+22);let p=0;for(const x of[...L,...C,new Uint8Array(e.buffer)]){out.set(x,p);p+=x.length}return out}
/* Lista de texturas de un .pmx (PMX 2.x): se recorre la cabecera, los vértices y las caras hasta la tabla de texturas */
function pmxTex(ab){const dv=new DataView(ab),u=new Uint8Array(ab);if(!(u[0]===80&&u[1]===77&&u[2]===88&&u[3]===32))return null;
  let p=8;const gc=u[p++],g=[...u.subarray(p,p+gc)];p+=gc;const td=new TextDecoder(g[0]?'utf-8':'utf-16le'),auv=g[1],vi=g[2],bi=g[5];
  const txt=()=>{const n=dv.getInt32(p,true);p+=4;const s=td.decode(u.subarray(p,p+n));p+=n;return s};
  txt();txt();txt();txt();
  const nv=dv.getInt32(p,true);p+=4;
  for(let i=0;i<nv;i++){p+=32+16*auv;const w=u[p++];
    if(w===0)p+=bi;else if(w===1)p+=2*bi+4;else if(w===2||w===4)p+=4*bi+16;else if(w===3)p+=2*bi+4+36;else return null;p+=4}
  const nf=dv.getInt32(p,true);p+=4+nf*vi;
  const nt=dv.getInt32(p,true);p+=4;const t=[];for(let i=0;i<nt;i++)t.push(txt());return t}
async function pmxPack(ab,get,name){const miss=[];let r=ab;
  try{const tex=pmxTex(ab);if(tex&&tex.length){const es=[[(name||'model.pmx').split(/[\\/]/).pop(),new Uint8Array(ab)]],seen=new Set();
    for(const t of tex){const rel=t.replace(/\\/g,'/'),k=norm(rel);if(!k||seen.has(k.toLowerCase()))continue;seen.add(k.toLowerCase());
      const b=await get(rel);if(b)es.push([k,b]);else miss.push(t)}
    if(es.length>1)r=zipStore(es).buffer}}catch(e){console.warn('PMX: no se pudo leer la tabla de texturas',e)}
  r.miss=miss;return r}
/* Si una textura no está en la ruta exacta que dice el .pmx, se busca por nombre en toda la carpeta del proyecto (hasta 4 niveles) */
let texIdx=null;
async function texIndex(){if(texIdx)return texIdx;texIdx={};
  const walk=async(h,dp)=>{for await(const[n,e]of h.entries()){if(e.kind==='file'){if(/\.(png|jpe?g|bmp|tga|gif|webp|spa|sph|dds)$/i.test(n)){const k=n.toLowerCase();if(!texIdx[k])texIdx[k]=e}}else if(dp<4&&!n.startsWith('.')){try{await walk(e,dp+1)}catch(_){}}}};
  try{if(dir)await walk(dir,0)}catch(_){}return texIdx}
async function texFind(u){const e=(await texIndex())[u.split('/').pop().toLowerCase()];return e?new Uint8Array(await(await e.getFile()).arrayBuffer()):null}
