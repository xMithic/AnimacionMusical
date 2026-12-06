/* Carpeta y modelos — escaneo de la carpeta de trabajo y alta de modelos */
async function scan(){fcache={};texIdx=null;files=[];ENT={};
for await(const [n,h] of dir.entries()){
 if(h.kind==='file'&&/\.(glb|gltf|zip|pmx|pmd)$/i.test(n)){files.push(n);ENT[n]=()=>fhToGlb(h,dir)}
 else if(h.kind==='directory'&&!n.startsWith('.')){try{const all=n.toLowerCase()==='models'; /* models/ = salida de «Publicar» (sin incrustar): se listan todos sus modelos; en otras carpetas solo el primero */
 for await(const [n2,h2] of h.entries())if(h2.kind==='file'&&(all?/\.(gltf|glb|zip|pmx|pmd)$/i:/\.(gltf|glb|pmx|pmd)$/i).test(n2)){const k=n+'/'+n2;files.push(k);ENT[k]=()=>fhToGlb(h2,h);if(!all)break}}catch(e){}}}
files.sort();await scanMusic();await scanAnim()}
async function fbuf(n){return fcache[n]||(fcache[n]=await ENT[n]())}
async function pickDir(){try{dir=await showDirectoryPicker({mode:'readwrite'})}catch(e){return}
await scan();const h=await dir.getFileHandle('index.html').catch(()=>null);
if(h&&confirm('¿Cargar la configuración del index.html de esta carpeta?'))await loadHtml(await(await h.getFile()).text());render()}
async function addModel(n,ab){try{const id=newId();ab=ab||await fbuf(n);bufs[id]=ab;credit(ab);
st.models.push({id,name:nmOf(n),file:n,visible:true,pos:[0,0,0],rot:[0,0,0],s:1,anim:'',loop:true,speed:1,outline:{enabled:false,color:'#000000',thickness:1,strength:2.5,glow:0}});
selId=id;msg=ab.miss&&ab.miss.length?'⚠ Faltan '+ab.miss.length+' textura(s) del PMX (se verán en blanco): '+ab.miss.slice(0,4).join(', ')+(ab.miss.length>4?'…':'')+'. Ponlas junto al .pmx con las mismas rutas.':'';render();push();pm({k:'sel',id})}catch(e){msg='❌ '+e.message;render()}}
