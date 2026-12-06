/* Publicar — codificación base64, generación del index.html, descarga, publicación e importación */
const b64=ab=>{const u=new Uint8Array(ab);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
const unb64=s=>{const t=atob(s),u=new Uint8Array(t.length);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);return u.buffer};
const j2=o=>JSON.stringify(o).replace(/</g,'\\u003c');
function build(emb,srcMap){srcMap=srcMap||{};const M={},c=JSON.parse(JSON.stringify(st));c.ui.credits=false;c.ui.creditsHtml='';c.music.tracks.forEach(t=>{t.lrc=fixLrc(t.lrc)});
c.models.forEach(m=>{if(srcMap[m.id])m.src=srcMap[m.id];else if(emb||!(/\.(glb|pmx|pmd)$/i.test(m.file)&&files.includes(m.file))){if(bufs[m.id])M[m.id]=b64(bufs[m.id])}else m.src=m.file});
const need=new Set();c.models.forEach(m=>{if((m.anim||'').startsWith('x:'))need.add(m.anim.slice(2))});if(c.ui.anims)Object.keys(lib.a).forEach(k=>need.add(k));
const X={sk:{},a:{}};need.forEach(k=>{const a=lib.a[k];if(!a)return;X.sk[a.s]=lib.sk[a.s];X.a[k]={name:a.name,loop:a.loop,fps:a.fps,n:a.n,s:a.s,r:b64(a.r.buffer),h:b64(a.h.buffer)}});
return TPL.replace(/\/\*TITLE\*\//g,()=>esc(c.title||'Visor 3D')).replace('/*CFG*/',()=>j2(c)).replace('/*MODELS*/',()=>j2(M)).replace('/*ANIMS*/',()=>j2(X))}
/* Publicar SIN incrustar: los modelos que no son un .glb/.pmx/.pmd suelto de la carpeta (p. ej. los .zip con un .pmx y sus texturas)
   se guardan como archivos en models/ y el index.html solo guarda su ruta. Devuelve {idDelModelo: 'models/archivo.ext'}. */
function modelOutName(m,used){const ab=bufs[m.id],u=new Uint8Array(ab,0,Math.min(4,ab.byteLength));
 const ext=(u[0]===80&&u[1]===75)?'zip':(u[0]===80&&u[1]===77&&u[2]===88&&u[3]===32)?'pmx':(u[0]===80&&u[1]===109&&u[2]===100)?'pmd':'glb';
 const base=String(m.file||m.name||m.id).split('/').pop().replace(/\.[^.]*$/,'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w.\-]+/g,'_').replace(/^_+|_+$/g,'')||'modelo';
 let n=base,k=2;while(used.has((n+'.'+ext).toLowerCase()))n=base+'-'+k++;
 used.add((n+'.'+ext).toLowerCase());return 'models/'+n+'.'+ext}
const direct=m=>/\.(glb|pmx|pmd)$/i.test(m.file)&&files.includes(m.file); /* se publican apuntando al archivo de la carpeta, sin copiarlos */
async function writeModels(){const map={},todo=st.models.filter(m=>bufs[m.id]&&!direct(m));if(!todo.length)return map;
 const used=new Set(st.models.filter(direct).map(m=>String(m.file).split('/').pop().toLowerCase())),md=await dir.getDirectoryHandle('models',{create:true});
 for(const m of todo){const p=modelOutName(m,used),w=await(await md.getFileHandle(p.slice(7),{create:true})).createWritable();await w.write(bufs[m.id]);await w.close();map[m.id]=p}
 return map}
function dl(html){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));a.download='index.html';a.click()}
async function pub(){if(!st.models.length){msg='Añade al menos un modelo antes de publicar.';render();return}
await autoLyrics();{const bad=noLyr();if(bad.length&&!confirm('Estas canciones NO tienen letra y se publicarán sin ella:\n'+bad.map(t=>'• '+(t.artist?t.artist+' – ':'')+t.title).join('\n')+'\n\n¿Publicar igual?')){msg='Publicación cancelada: faltan letras.';render();return}}
await prepNeeded();
if(dir){if(!confirm('Esto reemplaza index.html en la carpeta "'+dir.name+'". ¿Publicar?'))return;
try{const emb=!!st.pub.embed,map=emb?{}:await writeModels(),html=build(emb,map);
const w=await(await dir.getFileHandle('index.html',{create:true})).createWritable();await w.write(html);await w.close();const nm=await writeMusic(),nmod=Object.keys(map).length;
msg='✅ Publicado a las '+new Date().toLocaleTimeString()+': index.html actualizado en la carpeta ('+Math.round(html.length/1024)+' KB).'+(nmod?' '+nmod+' modelo(s) guardados en models/.':'')+(nm?' '+nm+' canción(es) copiadas a music/.':'')}
catch(err){msg='❌ No se pudo escribir en la carpeta: '+err.message}}
else{const html=build(true);dl(html);msg='Sin carpeta elegida: se descargó index.html con los modelos incrustados ('+Math.round(html.length/1024)+' KB), porque no hay dónde guardarlos aparte. Elige una carpeta para publicar sin incrustar.'}render()}
/* Busca un modelo por la ruta guardada en el index.html: archivo ya escaneado → ruta dentro de la carpeta (p. ej. models/x.zip) → descarga relativa si el panel se sirve por http */
async function srcBuf(p){try{if(ENT[p])return await fbuf(p)}catch(e){}
 if(dir){const u=await dirGet(dir,p);if(u)return u.buffer.slice(u.byteOffset,u.byteOffset+u.byteLength)}
 try{const r=await fetch(p);if(r.ok)return await r.arrayBuffer()}catch(e){}
 return null}
async function loadHtml(t){const g=id=>{const x=t.match(new RegExp('<script id="'+id+'" type="application/json">([\\s\\S]*?)<\\/script>'));return x?JSON.parse(x[1]):null};
const c=g('cfg'),M=g('mdl')||{};if(!c){alert('Ese archivo no es un visor exportado');return}
st=mg(DEF,c);st.cam.autoRotate=false;st.ui.rotBtn=false;st.ui.credits=false;st.ui.creditsHtml='';bufs={};sent.clear();anims={};selId=null;let lost=0;audioBlobs={};for(const k in mUrl)delete mUrl[k];
if(dir){try{const md=await dir.getDirectoryHandle('music');for(const t of st.music.tracks){try{const f=await(await md.getFileHandle(t.name)).getFile();audioBlobs[t.id]=f;mUrl[t.id]=URL.createObjectURL(f);t.fromDir=true}catch(e){}}}catch(e){}}
for(const m of st.models){if(M[m.id])bufs[m.id]=unb64(M[m.id]);else if(m.src){m.file=m.src;delete m.src;const b=await srcBuf(m.file);if(b)bufs[m.id]=b}}
st.models=st.models.filter(m=>bufs[m.id]||(lost++,false));
for(const t of st.music.tracks)if(!t.cover&&audioBlobs[t.id])TAGS.read(audioBlobs[t.id]).then(async g=>{if(g.pic){t.cover=await coverUrl(g.pic);render();push()}});msg=lost?(dir?lost+' modelo(s) no se encontraron en models/ ni en la carpeta y se omitieron.':lost+' modelo(s) están en models/, fuera del index.html. Elige primero la «carpeta de trabajo» del proyecto y vuelve a abrir el index.html (o abre el panel con npm run serve).'):'';st.music.tracks.forEach(t=>{t.lrc=fixLrc(t.lrc)});autoLyrics();
const X=g('anm');if(X&&X.a){for(const s in X.sk)lib.sk[s]=X.sk[s];for(const k in X.a){const a=X.a[k];a.r=new Int16Array(unb64(a.r));a.h=new Float32Array(unb64(a.h));lib.a[k]=a;libSent.delete(k)}libDirty=true;libVer++}
ready=false;$('F').srcdoc=previewDoc()}
$('fi').onchange=async e=>{const f=e.target.files[0];if(!f)return;await loadHtml(await f.text());e.target.value='';render()};
