/* Escena 3D · modelos MMD (.pmx/.pmd) cargados de forma nativa con MMDLoader, sin convertir a .glb (se concatena con las demás partes de scene/ en un único módulo; ver README) */
const MMD_S=.08, /* 1 unidad MMD ≈ 8 cm: deja los modelos en metros, como los .glb */
MMD_RX=/\.(pmx|pmd)$/i,
WHITE_PX='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC', /* textura que falta → píxel blanco opaco (el material se ve liso, no desaparece) */
MMD_MIME={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',bmp:'image/bmp',webp:'image/webp',spa:'image/bmp',sph:'image/bmp'};
/* Tipo de modelo por su cabecera: PMX · PMD · ZIP (con .pmx/.pmd y texturas) · cualquier otra cosa = .glb */
const sniff=ab=>{const u=new Uint8Array(ab,0,Math.min(4,ab.byteLength));
  return u[0]===80&&u[1]===77&&u[2]===88&&u[3]===32?'pmx':u[0]===80&&u[1]===109&&u[2]===100?'pmd':u[0]===80&&u[1]===75?'zip':'glb'};
const mmdKey=u=>{try{u=decodeURIComponent(u)}catch(_){}const o=[];for(const s of u.replace(/\\/g,'/').split('/')){if(s==='..')o.pop();else if(s&&s!=='.')o.push(s)}return o.join('/').toLowerCase()};
async function unzipB(ab){const dv=new DataView(ab),u=new Uint8Array(ab);let e=ab.byteLength-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw new Error('ZIP inválido');
  const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const m={};
  for(let i=0;i<n;i++){const meth=dv.getUint16(p+10,true),cs=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true),name=new TextDecoder().decode(u.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
    if(name.endsWith('/'))continue;
    m[name]=async()=>{const s=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true),d=u.subarray(s,s+cs);if(meth===0)return d;
      return new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())}}
  return m}
/* Carga un modelo MMD y entrega {scene,animations,mmd} como hace GLTFLoader.
   · m.src (carpeta del proyecto): MMDLoader resuelve las texturas relativas al .pmx, sin tocar nada.
   · buf (incrustado): un .pmx/.pmd suelto, o un ZIP con el .pmx y sus texturas; las texturas se sirven desde el propio ZIP. */
async function loadMMD(m,buf,ok,ko,prog){
  const miss=[];let loaded=false,bad=0,bt=0;
  /* LoadingManager propio: cuenta el .pmx y cada textura; su onLoad solo salta cuando TODO terminó (así la pantalla de inicio espera a las texturas) */
  const st=LST[m.id]||(LST[m.id]={pf:0,tf:0,tdone:false}),
  texMgr=()=>{const g=new THREE.LoadingManager();g.onProgress=(u,l,t)=>{st.tf=t?l/t:1};g.onLoad=()=>{st.tf=1;st.tdone=true};return g};
  const say=()=>{if(parent!==window)parent.postMessage({k:'mmd',id:m.id,miss,bad},PMO)},
  fin=mesh=>{loaded=true;setTimeout(()=>{st.tdone=true},120000); /* válvula de seguridad: una textura colgada no bloquea la entrada para siempre */
  ok({scene:mesh,animations:[],mmd:true});if(miss.length){console.warn('MMD: texturas no encontradas',miss);say()}},
  /* un fallo al leer una textura NO es un fallo del modelo: se cuenta y el modelo sigue; solo antes de cargar es fatal */
  tko=e=>{if(!loaded){ko(e);return}bad++;console.warn('MMD: textura que no se pudo leer',e&&e.target&&e.target.src||e);clearTimeout(bt);bt=setTimeout(say,300)};
  try{
    if(!buf){new MMDLoader(texMgr()).load(m.src,fin,prog,tko);return}
    const k=sniff(buf),T=new Map();let pk='model.'+(k==='pmd'?'pmd':'pmx'),pb=buf;
    if(k==='zip'){
      const z=await unzipB(buf),ns=Object.keys(z).filter(n=>!n.startsWith('__MACOSX')&&!/(^|\/)\._/.test(n)),
        pn=ns.filter(n=>MMD_RX.test(n)).sort((a,b)=>a.split('/').length-b.split('/').length)[0];
      if(!pn)throw new Error('El ZIP no contiene .pmx ni .pmd');
      const base=pn.includes('/')?pn.slice(0,pn.lastIndexOf('/')+1):'',b0=await z[pn]();
      pk='model.'+pn.slice(pn.lastIndexOf('.')+1).toLowerCase();pb=b0.buffer.slice(b0.byteOffset,b0.byteOffset+b0.byteLength);
      for(const n of ns){if(n===pn)continue;const ext=n.slice(n.lastIndexOf('.')+1).toLowerCase();if(!/^(png|jpe?g|gif|bmp|webp|tga|dds|spa|sph)$/.test(ext))continue;
        const u=URL.createObjectURL(new Blob([await z[n]()],{type:MMD_MIME[ext]||'application/octet-stream'}));
        T.set(mmdKey(n.startsWith(base)?n.slice(base.length):n),u);const bn='b:'+mmdKey(n.split('/').pop());if(!T.has(bn))T.set(bn,u)}}
    else if(k!=='pmx'&&k!=='pmd')throw new Error('Formato de modelo no reconocido');
    const mu=URL.createObjectURL(new Blob([pb])),mgr=texMgr();
    /* Todas las URL (el propio .pmx y cada textura) pasan por aquí: se sirven desde el ZIP/buffer sin salir a la red */
    mgr.setURLModifier(u=>{if(/^(data|blob):/i.test(u))return u;const q=mmdKey(u);if(q===pk)return mu;
      const h=T.get(q)||T.get('b:'+q.split('/').pop());if(h)return h;if(!miss.includes(q))miss.push(q);return WHITE_PX});
    new MMDLoader(mgr).load(pk,fin,prog,tko);
  }catch(e){ko(e)}
}

/* ---- Aspecto: shader toon estilo Uma Musume (UmaViewer / Unity) ----
   Cada material de MMDLoader se reemplaza por un ShaderMaterial propio:
   · color de la textura × diffuse, sombreado en DOS TONOS (sombra teñida de azul/violeta, más suave en piel) con luz fija respecto a la cámara,
   · luz de borde suave, brillo de pelo y ojos/cejas/pestañas sin sombrear,
   · contorno exterior por casco invertido (segunda malla con las mismas pieles y morfos) con grosor constante en píxeles y color = textura oscurecida.
   Nada de esto toca huesos, animaciones ni física. */
const TOON_U={uBright:{value:1},uLight:{value:new THREE.Vector3(.5,.62,.6).normalize()},uOutline:{value:new THREE.Vector2(.002,.002)}},
  TOON_WHITE=(()=>{const t=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t})(),
  RX_UNLIT=/eye|目|瞳|まつ|睫|眉|brow|lash|highlight|ハイライト|iris|pupil/i,RX_SKIN=/face|顔|skin|肌|頬|cheek|mouth|口|舌|歯|tooth|teeth|tongue/i,RX_HAIR=/hair|髪|ヘア/i;
function toonUpdate(){const l=(cfg&&cfg.light&&+cfg.light.line)||0,w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
  TOON_U.uOutline.value.set(2*l/w,2*l/h);TOON_U.uBright.value=(cfg&&cfg.light?+cfg.light.exposure:1.1)/1.1}
const TOON_VS=hull=>`varying vec2 vUv;varying vec3 vN;varying vec3 vP;
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
${hull?'attribute vec3 onrm;uniform vec2 uOutline;':''}
void main(){vUv=uv;
#include <beginnormal_vertex>
#include <morphnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>
vec4 mv=modelViewMatrix*vec4(transformed,1.0);vP=mv.xyz;vN=normalize(normalMatrix*objectNormal);gl_Position=projectionMatrix*mv;
${hull?`vec3 on=onrm;
#ifdef USE_SKINNING
on=(skinMatrix*vec4(on,0.0)).xyz;
#endif
vec2 d=(normalMatrix*on).xy;d/=max(length(d),1e-4);gl_Position.xy+=d*uOutline*gl_Position.w;`:''}
}`;
const TOON_FS=`uniform sampler2D map;uniform vec3 uColor,uTint,uLight;uniform float uOpacity,uAlphaTest,uUnlit,uSoft,uHair,uBright;
varying vec2 vUv;varying vec3 vN;varying vec3 vP;
void main(){vec4 t=texture2D(map,vUv);float a=t.a*uOpacity;if(a<uAlphaTest)discard;
vec3 b=pow(max(t.rgb*uColor,vec3(0.0)),vec3(1.0/2.2));
vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=normalize(-vP),L=normalize(uLight);
float ndl=dot(N,L),lit=smoothstep(0.02-uSoft,0.02+uSoft,ndl);
vec3 c=mix(b*uTint,b,lit);
float fr=pow(1.0-clamp(dot(N,V),0.0,1.0),3.0);c+=b*fr*0.18*smoothstep(-0.2,0.5,ndl);
float ring=exp(-pow((N.y-0.62)/0.14,2.0))*max(N.z,0.0)*lit;c+=uHair*ring*(b*0.6+0.12);
c=mix(c,b,uUnlit)*uBright;gl_FragColor=vec4(pow(clamp(c,0.0,1.0),vec3(2.2)),a);
#include <colorspace_fragment>
}`;
const HULL_FS=`uniform sampler2D map;uniform vec3 uColor,uLine;uniform float uOpacity;varying vec2 vUv;varying vec3 vN;varying vec3 vP;
void main(){vec4 t=texture2D(map,vUv);if(t.a*uOpacity<0.5)discard;
vec3 b=pow(max(t.rgb*uColor,vec3(0.0)),vec3(1.0/2.2))*uLine;gl_FragColor=vec4(pow(b,vec3(2.2)),1.0);
#include <colorspace_fragment>
}`;
/* Normales suavizadas por posición (en MMD los bordes duros duplican vértices y el contorno se abriría en grietas) */
function toonSmooth(g){if(g.attributes.onrm)return;const p=g.attributes.position,n=g.attributes.normal,c=p.count,mp=new Map(),ix=new Int32Array(c),ac=[];
  for(let i=0;i<c;i++){const k=Math.round(p.getX(i)*500)+','+Math.round(p.getY(i)*500)+','+Math.round(p.getZ(i)*500);let j=mp.get(k);if(j===undefined){j=ac.length/3;mp.set(k,j);ac.push(0,0,0)}ix[i]=j;ac[j*3]+=n.getX(i);ac[j*3+1]+=n.getY(i);ac[j*3+2]+=n.getZ(i)}
  const o=new Float32Array(c*3);for(let i=0;i<c;i++){const j=ix[i]*3,x=ac[j],y=ac[j+1],z=ac[j+2],l=Math.hypot(x,y,z)||1;o[i*3]=x/l;o[i*3+1]=y/l;o[i*3+2]=z/l}
  g.setAttribute('onrm',new THREE.BufferAttribute(o,3))}
function mmdLook(mesh){
  const aniso=Math.min(8,R.capabilities.getMaxAnisotropy()),old=Array.isArray(mesh.material)?mesh.material:[mesh.material],hull=[];let any=false;
  const mats=old.map(m=>{if(!m)return m;
    if(m.map){m.map.colorSpace=THREE.SRGBColorSpace;m.map.anisotropy=aniso;m.map.needsUpdate=true}
    const nm=m.name||'',eye=RX_UNLIT.test(nm),skin=!eye&&RX_SKIN.test(nm),hair=!eye&&RX_HAIR.test(nm),
      c=(m.color||m.diffuse||new THREE.Color(1,1,1)).clone(),k=1/Math.max(.8,c.r,c.g,c.b);c.multiplyScalar(k);
    const u={...TOON_U,map:{value:m.map||TOON_WHITE},uColor:{value:c},uOpacity:{value:m.opacity===undefined?1:m.opacity},uAlphaTest:{value:m.alphaTest||0},
      uUnlit:{value:eye?1:0},uSoft:{value:skin?.2:.1},uHair:{value:hair?.12:0},
      uTint:{value:skin?new THREE.Vector3(.9,.8,.83):hair?new THREE.Vector3(.62,.64,.85):new THREE.Vector3(.72,.73,.88)}};
    const t=new THREE.ShaderMaterial({uniforms:u,vertexShader:TOON_VS(false),fragmentShader:TOON_FS,side:m.side,transparent:m.transparent,depthWrite:m.depthWrite,blending:m.blending});
    t.name=nm;
    /* contorno: no en ojos/cejas/pestañas ni en materiales semitransparentes (rubor, sombras) */
    if(eye||(m.opacity!==undefined&&m.opacity<.99))hull.push(new THREE.ShaderMaterial({visible:false}));
    else{any=true;hull.push(new THREE.ShaderMaterial({uniforms:{uOutline:TOON_U.uOutline,map:u.map,uColor:u.uColor,uOpacity:u.uOpacity,uLine:{value:new THREE.Vector3(.4,.36,.42)}},
      vertexShader:TOON_VS(true),fragmentShader:HULL_FS,side:THREE.BackSide}))}
    m.dispose&&m.dispose();return t});
  mesh.material=Array.isArray(mesh.material)?mats:mats[0];
  if(any&&mesh.isSkinnedMesh&&Array.isArray(mesh.material)){
    toonSmooth(mesh.geometry);
    const h=new THREE.SkinnedMesh(mesh.geometry,hull);h.bind(mesh.skeleton,mesh.bindMatrix);
    h.morphTargetInfluences=mesh.morphTargetInfluences;h.morphTargetDictionary=mesh.morphTargetDictionary;
    h.frustumCulled=false;h.userData.hull=true;h.castShadow=false;h.receiveShadow=false;mesh.add(h)}
  toonUpdate()}
