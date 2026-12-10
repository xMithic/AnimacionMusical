/* Escena 3D · alta de modelos, encuadre automático y sombras (se concatena con las demás partes de scene/ en un único módulo; ver README) */
function b64buf(id){const s=B64[id];if(!s)return;const t=atob(s),u=new Uint8Array(t.length);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);return u.buffer}
/* Estado de carga por modelo (lo lee la pantalla de inicio): pf = bytes del modelo, tf = texturas, tdone = texturas listas */
const LST={};
function add(m){
  const st=LST[m.id]={pf:0,tf:0,tdone:false};
  const done=g=>{const sc=g.scene;if(!g.mmd)st.tdone=true; /* MMD: las texturas siguen bajando después; las marca su LoadingManager */
   
    if(g.mmd){mmdLook(sc);sc.scale.setScalar(MMD_S);sc.frustumCulled=false;sc.updateMatrixWorld(true)} /* MMD: unidades MMD → metros; el cuerpo baila fuera de su esfera inicial */
    const b=new THREE.Box3().setFromObject(sc),c=b.getCenter(new THREE.Vector3());
    sc.position.set(-c.x,-b.min.y,-c.z);
    sc.rotation.y=g.mmd?0:Math.PI; /* MMDLoader ya deja el modelo mirando a +Z (hacia la cámara) */
    sc.traverse(o=>{if(o.isMesh)o.castShadow=!o.userData.hull});
    const w=new THREE.Group();w.add(sc);root.add(w);
    items[m.id]={w,sc,mx:new THREE.AnimationMixer(sc),clips:g.animations,act:null};if(g.mmd)startPhys(items[m.id]);
    anims[m.id]=g.animations.map(a=>a.name);needFrame=true;$('ld').style.width='0';apply();
    if(parent!==window)parent.postMessage({k:'info',anims},PMO)};
  const buf=m.src?null:(bufs[m.id]||b64buf(m.id));
  if(!m.src&&!buf)return;
  items[m.id]={};
  const prog=e=>{if(e&&e.total){const f=Math.min(1,e.loaded/e.total);st.pf=f;$('ld').style.width=f*100+'%'}},
    fromBuf=b=>{if(sniff(b)!=='glb')loadMMD(m,b,done,e=>fail(m.id,e),prog);else ldr.parse(b,'',done,e=>fail(m.id,e))};
  /* .zip externo (modelo MMD empaquetado por el panel): se descarga como archivo y se abre igual que uno incrustado */
  if(m.src&&/\.zip$/i.test(m.src)){fetchBuf(m.src,prog).then(fromBuf,e=>fail(m.id,e));return}
  if(m.src?MMD_RX.test(m.src):sniff(buf)!=='glb'){loadMMD(m,m.src?null:buf,done,e=>fail(m.id,e),prog);return}
  if(m.src)ldr.load(m.src,done,prog,e=>fail(m.id,e));
  else fromBuf(buf);
}
/* Descarga con progreso (la barra de carga se llena con los bytes reales) */
async function fetchBuf(u,prog){let r=window.__pre&&window.__pre[u];if(r){delete window.__pre[u];r=await r}
  if(!r||!r.ok)r=await fetch(u); /* sin descarga adelantada (o falló): la normal */
  if(!r.ok)throw new Error('HTTP '+r.status+' · '+u);
  const L=+r.headers.get('content-length')||0;
  if(!r.body||!L){const b=await r.arrayBuffer();prog&&prog({loaded:1,total:1});return b}
  const rd=r.body.getReader(),ch=[];let n=0;
  for(;;){const{done,value}=await rd.read();if(done)break;ch.push(value);n+=value.length;prog&&prog({loaded:n,total:L})}
  const o=new Uint8Array(n);let p=0;for(const c of ch){o.set(c,p);p+=c.length}return o.buffer}
function frame(){needFrame=false;const b=new THREE.Box3().setFromObject(root);if(b.isEmpty())return;
  const s=b.getSize(new THREE.Vector3()),ct=b.getCenter(new THREE.Vector3()),r=Math.max(s.x,s.y,s.z)/2||1,d=r/Math.sin(cam.fov*Math.PI/360)*1.15;
  cam.position.copy(ct).add(new THREE.Vector3(0,.2,1).normalize().multiplyScalar(d));ctl.target.copy(ct);ctl.minDistance=d*.2;ctl.maxDistance=d*4;
  fitShadow()}
const _b=new THREE.Box3(),_c=new V3(),_s=new V3(),LD3=new V3(.5,1,.7).normalize();let shSz=1024;
/* Ajusta la cámara de sombras a todos los modelos (aunque estén lejos del centro o se muevan bailando) */
function fitShadow(){_b.setFromObject(root);if(_b.isEmpty())return;_b.getCenter(_c);_b.getSize(_s);
  const r=Math.max(_s.length()/2,.5)*1.15+1.2;
  dl.position.copy(_c).addScaledVector(LD3,r*3);dl.target.position.copy(_c);dl.target.updateMatrixWorld();
  const sc=dl.shadow.camera;sc.left=-r;sc.right=r;sc.top=r;sc.bottom=-r;sc.near=.1;sc.far=r*6.5;sc.updateProjectionMatrix();
  const sz=r>5?2048:1024;if(sz!==shSz){shSz=sz;dl.shadow.mapSize.set(sz,sz);if(dl.shadow.map){dl.shadow.map.dispose();dl.shadow.map=null}}}
