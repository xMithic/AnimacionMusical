/* Escena 3D · física de pelo, cola y falda de los modelos MMD (.pmx/.pmd) (se concatena con las demás partes de scene/ en un único módulo; ver README)

   Es el cálculo de UmaViewer / Uma Musume portado a JS, en dos piezas que trabajan juntas:

   1) CySpringSolver.SolveBone (modo 60 fps) — cada hueso dinámico del .pmx es un muelle:
        v = previa − actual;  fuerza = rigidez·aim + arrastre·v − gravedad;  nueva = actual − v·ts + fuerza·1.5·ts
        → se devuelve a la longitud del hueso desde su cabeza → colisiones esfera/cápsula (con reajuste de longitud) → el hueso gira de aim a la nueva dirección.
      Constantes originales: rigidez/1000/30, arrastre/100/30, gravedad/10000/30. La rotación de reposo es InitLocalRotation sobre la rotación (ya simulada) del
      padre, igual que en el juego, y las cadenas se resuelven de raíz a punta.

   2) SkirtController + CySpringSolver.UpdateSkirt/EvaluateJoint/ApplyKneePlane — «plano de rodilla»: cada columna de la falda es un panel que cuelga de la cadera.
      Con la posición de rodillas y tobillos (esferas) se calcula el ángulo de apertura que necesita el panel para que las piernas queden por detrás
      (Evaluation, ponderado por el ángulo de influencia 30°→90°) y con él un plano que atraviesa la raíz del panel. Todos los huesos de la columna se mantienen
      por delante de ese plano. Así la falda se abre ANTES de que la pierna la alcance, en vez de dejar que la atraviese y empujarla después.

   Los parámetros reales de cada hueso (CySpringParamDataAsset, SkirtParamDataAsset) viven en los assets del juego y no vienen en el .pmx: aquí se estiman por categoría
   (nombre del cuerpo rígido/hueso) en las unidades del juego [rigidez, arrastre, gravedad, límite de ángulo °]. Las colisiones salen de los cuerpos rígidos del .pmx.
   El solver trabaja en unidades MMD: las fuerzas absolutas (rigidez, gravedad) se escalan por 1/MMD_S para que el resultado sea el mismo que en metros.

   Falda (y abrigo): se mantiene la gravedad alta del pelo. La pose de modelado del abrigo/falda es más abierta de lo que cuelga la tela, y la gravedad es la que la «cierra»;
   con gravedad baja la falda quedaba abierta en A y el abrigo en alas rígidas. Lo que antes dejaba a las piernas atravesar la tela se resuelve con la colisión, no con
   menos gravedad: el radio de colisión de cada nodo sale de la malla (lo que la tela se mete por dentro de la línea de huesos, porque la piel de la falda no cuelga
   exactamente de los huesos) y el plano de rodilla abre el panel solo cuando una pierna lo alcanza. Un panel sin ninguna pierna cerca no tiene plano y puede cerrarse libre. */
/*@cfg SP_PRESET*/const SP_PRESET=[
  [/Tail/i,200,600,1600,75],[/Ear/i,830,1200,0,9],[/Bust/i,670,1200,0,8],[/Skirt/i,900,1200,1600,45],[/Hair/i,270,700,1070,18]]/*@end*/,SP_DEF=[270,700,1600,12],
  SP_JUMP2=25, /* salto de la cadera > 5 unidades en un fotograma = corte de animación: la cadena se recoloca */
  SP_FS=1/MMD_S;
/*@cfg SKC*/const SKC={
  kneeR:.6,ankleR:.45, /* esferas de rodilla y tobillo (unidades MMD) con las que se evalúa la apertura del panel (SkirtParamData: KneeColliderRadius / AnkleColliderRadius) */
  infl:30,inflMax:90,  /* ángulos de influencia (°): hasta infl pesa entero, a inflMax ya no influye (InfluenceAngle / InfluenceMaxAngle) */
  pad:.12,padIn:1,padMax:.8 /* radio de cada nodo de falda = pad + lo que la tela se mete hacia dentro (padIn·medido), con tope padMax */
}/*@end*/;
const _sM=new THREE.Matrix4(),_sI=new THREE.Matrix4(),_sQ=new THREE.Quaternion(),_sQ2=new THREE.Quaternion(),
  _sH=new V3(),_sA=new V3(),_sN=new V3(),_sV=new V3(),_sD=new V3(),_sR=new V3(),_sC=new V3(),
  _kJ=new V3(),_kC=new V3(),_kS=new V3(),_kU=new V3(),_kRh=new V3(),_kA=new V3(),_kN=new V3(),_kT=new V3(),_kQ=new Q();
function spFix(n,h,len){const x=n.x-h.x,y=n.y-h.y,z=n.z-h.z,l=Math.sqrt(x*x+y*y+z*z);
  if(l<1e-9){n.set(h.x,h.y-len,h.z);return}n.set(h.x+x/l*len,h.y+y/l*len,h.z+z/l*len)}
/* CySpringSolver.Collide: esfera y cápsula (en el .pmx: cuerpos rígidos estáticos de piernas/pelvis) */
function spCollide(s,n,h){const len=s.len;
  for(let it=0;it<3;it++)for(const c of s.cols){const R=c.r+s.rad,A=c.A,B=c.B;
    if(c.sph){const dx=n.x-A.x,dy=n.y-A.y,dz=n.z-A.z,q=dx*dx+dy*dy+dz*dz;
      if(q<=R*R){const d=Math.sqrt(q);if(d<1e-9)n.set(A.x,A.y+R,A.z);else n.set(dx/d*R+A.x,dy/d*R+A.y,dz/d*R+A.z);spFix(n,h,len)}continue}
    const abx=B.x-A.x,aby=B.y-A.y,abz=B.z-A.z,abL=Math.sqrt(abx*abx+aby*aby+abz*abz)||1e-9,
      apx=n.x-A.x,apy=n.y-A.y,apz=n.z-A.z,t=(apx*abx+apy*aby+apz*abz)/abL;
    if(t>=0&&t<abL){const qx=t*abx/abL,qy=t*aby/abL,qz=t*abz/abL,ox=apx-qx,oy=apy-qy,oz=apz-qz,d=Math.sqrt(ox*ox+oy*oy+oz*oz);
      if(d<R){if(d<1e-9)n.set(qx+A.x,qy+A.y+R,qz+A.z);else{const k=R/d;n.set(qx+A.x+ox*k,qy+A.y+oy*k,qz+A.z+oz*k)}spFix(n,h,len);continue}}
    const aq=apx*apx+apy*apy+apz*apz;
    if(R*R<aq){const bx=n.x-B.x,by=n.y-B.y,bz=n.z-B.z,bq=bx*bx+by*by+bz*bz;
      if(bq<=R*R){const d=Math.sqrt(bq);if(d>1e-9)n.set(bx/d*R+B.x,by/d*R+B.y,bz/d*R+B.z)}}
    else{const d=Math.sqrt(aq);if(d>1e-9)n.set(apx/d*R+A.x,apy/d*R+A.y,apz/d*R+A.z)}}}
/* Plano de rodilla (SolveBone, IsCheckSkirtKnee): el nodo se mantiene a `rad` por delante del plano del panel y vuelve a la longitud del hueso */
function spPlane(s,n,h){const p=s.pl;if(!p)return;
  const d=(n.x-p.o.x)*p.n.x+(n.y-p.o.y)*p.n.y+(n.z-p.o.z)*p.n.z;
  if(d<s.rad){const k=s.rad-d;n.x+=p.n.x*k;n.y+=p.n.y*k;n.z+=p.n.z*k;spFix(n,h,s.len)}}
/* Rotación de `v` por ángulo `deg` (grados) alrededor de `ax` (unitario), en `out` */
function skRot(out,ax,deg,v){_kQ.setFromAxisAngle(ax,deg*Math.PI/180);return out.copy(v).applyQuaternion(_kQ)}
/* CySpringSolver.EvaluateJoint: ángulo (grados, sobre el eje del panel) que hay que abrir el panel hasta que la esfera (joint, radius) quede tangente a él,
   ponderado a la baja entre infl e inflMax. Una esfera detrás del panel da un ángulo negativo (margen para cerrarse). Devuelve el máximo con `ev`. */
function skJoint(ev,J,rad,P){
  const R=P.R,Cc=P.C,n=P.n,a=P.a,ctr=P.ctr;
  const dx=J.x-R.x,dy=J.y-R.y,dz=J.z-R.z;
  /* distancia con signo del lado exterior de la esfera al plano inicial del panel */
  const height=(J.x-Cc.x)*n.x+(J.y-Cc.y)*n.y+(J.z-Cc.z)*n.z+rad;
  const dSq=dx*dx+dy*dy+dz*dz,dist=Math.sqrt(dSq);if(dist<1e-6)return ev;
  const tg=Math.sqrt(Math.max(0,dSq-rad*rad)),along=tg/dist*tg,side=rad/dist*tg; /* punto de tangencia: componente sobre d y sobre eje×d */
  let ex=a.y*dz-a.z*dy,ey=a.z*dx-a.x*dz,ez=a.x*dy-a.y*dx;const eL=Math.sqrt(ex*ex+ey*ey+ez*ez);if(eL<1e-9)return ev;ex/=eL;ey/=eL;ez/=eL;
  const sx=Cc.x-R.x,sy=Cc.y-R.y,sz=Cc.z-R.z,sL=Math.sqrt(sx*sx+sy*sy+sz*sz);if(sL<1e-9)return ev;const ux=sx/sL,uy=sy/sL,uz=sz/sL; /* dirección inicial del panel */
  const proj=((dx/dist)*along+ex*side)*ux+((dy/dist)*along+ey*side)*uy+((dz/dist)*along+ez*side)*uz;
  const vx=proj*ux+height*n.x,vy=proj*uy+height*n.y,vz=proj*uz+height*n.z,vL=Math.sqrt(vx*vx+vy*vy+vz*vz);
  let ang=0;if(vL>1.19e-7)ang=Math.acos(Math.max(-1,Math.min(1,(vx*ux+vy*uy+vz*uz)/vL)))*180/Math.PI;
  if(height<0)ang=-ang;
  else{ /* se abre el panel `ang` y se mide cuánto queda la articulación respecto a él, visto desde el centro de la cadera */
    skRot(_kT,a,ang,_kS.set(sx,sy,sz));
    const jx=J.x-ctr.x,jy=J.y-ctr.y,jz=J.z-ctr.z,jL=Math.sqrt(jx*jx+jy*jy+jz*jz),
      px=_kT.x+R.x-ctr.x,py=_kT.y+R.y-ctr.y,pz=_kT.z+R.z-ctr.z,pL=Math.sqrt(px*px+py*py+pz*pz);
    if(jL<1e-6||pL<1e-6)return ev;
    const inf=Math.acos(Math.max(-1,Math.min(1,(px*jx+py*jy+pz*jz)/(pL*jL))))*180/Math.PI;
    if(inf>SKC.inflMax)return ev; /* (el juego aquí fija ev a 0 como mínimo: el panel no podría cerrarse más que su pose original y la falda queda abierta; sin influencia no se toca) */
    ang*=inf>SKC.infl?1-(inf-SKC.infl)/(SKC.inflMax-SKC.infl):1}
  return ang>ev?ang:ev}
/* SkirtController.UpdateSkirt + ApplyKneePlane: un plano por panel (columna de falda) a partir de rodillas y tobillos de este fotograma */
function skPanels(sp){const L=sp.leg;if(!L||!sp.P.length)return;
  const J=[L.kl,L.al,L.kr,L.ar],JR=[SKC.kneeR,SKC.ankleR,SKC.kneeR,SKC.ankleR];
  for(let i=0;i<4;i++){if(!J[i]){L.J[i]=null;continue}_sM.multiplyMatrices(_sI,J[i].matrixWorld);(L.J[i]||(L.J[i]=new V3())).setFromMatrixPosition(_sM)}
  for(const P of sp.P){const r=P.root,b=r.b;
    b.quaternion.copy(r.rq);b.updateMatrixWorld(true); /* raíz del panel en su pose de reposo, sobre la cadera animada */
    _sM.multiplyMatrices(_sI,b.matrixWorld);P.R.setFromMatrixPosition(_sM);_sQ.setFromRotationMatrix(_sM);
    _kS.copy(r.ax).applyQuaternion(_sQ).normalize(); /* dirección del panel (raíz → hijo) */
    P.C.copy(P.R).addScaledVector(_kS,r.len);
    _sM.multiplyMatrices(_sI,b.parent.matrixWorld);P.ctr.setFromMatrixPosition(_sM);_sQ2.setFromRotationMatrix(_sM);
    _kU.set(0,1,0).applyQuaternion(_sQ2); /* «arriba» de la cadera */
    _kRh.copy(P.R).sub(P.ctr);_kRh.addScaledVector(_kU,-_kRh.dot(_kU)); /* hacia fuera, en horizontal, desde el centro de la cadera */
    if(_kRh.lengthSq()<1e-8){P.pl.n.set(0,0,0);r.pl=null;continue}
    _kRh.normalize();
    _kA.crossVectors(_kS,_kRh);if(_kA.lengthSq()<1e-8){r.pl=null;continue}_kA.normalize(); /* eje de apertura: a × panel = hacia fuera */
    _kN.crossVectors(_kA,_kS).normalize();                                                 /* normal del panel, hacia fuera */
    P.a.copy(_kA);P.n.copy(_kN);
    let ev=-360;
    for(let i=0;i<4;i++)if(L.J[i]&&J[i])ev=skJoint(ev,L.J[i],JR[i],P);
    const ok=ev>-360&&isFinite(ev);
    for(const s of P.S){
      if(!ok){s.pl=null;continue}
      if(!s.pl)s.pl={n:new V3(),o:new V3()};
      skRot(s.pl.n,_kA,ev-P.off,_kN).normalize(); /* plano de rodilla: normal inicial girada Evaluation − OffsetAngle sobre el eje, por la raíz del panel */
      s.pl.o.copy(P.R)}}}
function buildSprings(sc){
  const md=sc.geometry&&sc.geometry.userData&&sc.geometry.userData.MMD;if(!md||!md.rigidBodies||!md.rigidBodies.length)return null;
  const bones=sc.skeleton.bones,inv=sc.skeleton.boneInverses,dyn=new Map(),cols=[];
  for(const r of md.rigidBodies){if(r.boneIndex<0||r.boneIndex>=bones.length)continue;
    if(r.type!==0){if(!dyn.has(r.boneIndex))dyn.set(r.boneIndex,r)}
    else if((r.shapeType===0||r.shapeType===2)&&!/anchor/i.test(r.name||'')&&r.groupTarget)cols.push(r)}
  /* colisionadores (esfera/cápsula) guardados en el espacio de su hueso; se pasan al espacio del modelo en cada fotograma */
  const C=cols.map(r=>{const P=new V3().fromArray(r.position),h=r.shapeType===2?(r.height||0)/2:0,u=new V3(0,1,0).applyEuler(new THREE.Euler(r.rotation[0],r.rotation[1],r.rotation[2])),
    a=P.clone().addScaledVector(u,-h).applyMatrix4(inv[r.boneIndex]),b=P.clone().addScaledVector(u,h).applyMatrix4(inv[r.boneIndex]);
    return{bone:bones[r.boneIndex],a,b,A:new V3(),B:new V3(),r:r.width,sph:r.shapeType===0||h<1e-6,g:r.groupIndex,m:r.groupTarget}});
  const depth=b=>{let d=0;for(;b.parent&&b.parent!==sc;b=b.parent)d++;return d};
  /* piel de la falda por hueso (posición de reposo + peso), para medir cuánto se mete la tela por dentro de la línea de huesos */
  const g=sc.geometry,pa=g.attributes.position,sia=g.attributes.skinIndex,swa=g.attributes.skinWeight,skin=new Map();
  if(pa&&sia&&swa)for(let i=0;i<pa.count;i++)for(let k=0;k<4;k++){const w=swa.array[i*4+k];if(w<.25)continue;const bi=sia.array[i*4+k],d=dyn.get(bi);
    if(!d||!/skirt/i.test((d.name||'')+' '+bones[bi].name))continue;let a=skin.get(bi);if(!a)skin.set(bi,a=[]);a.push(pa.array[i*3],pa.array[i*3+1],pa.array[i*3+2])}
  const bind=i=>new V3().setFromMatrixPosition(new THREE.Matrix4().copy(inv[i]).invert());
  const S=[...dyn.keys()].map(i=>{const b=bones[i],r=dyn.get(i),kids=b.children.filter(c=>c.isBone),ch=kids.find(c=>dyn.has(bones.indexOf(c)))||kids[0];
    let ax,len;
    if(ch&&ch.position.lengthSq()>1e-8){ax=ch.position.clone();len=ax.length();ax.normalize()}
    else{ax=b.position.clone().applyQuaternion(b.quaternion.clone().invert());len=ax.length();if(len<1e-4){ax.set(0,-1,0);len=.6}else ax.normalize();if(len<.3)len=.6}
    const nm=(r.name||'')+' '+b.name,pr=(SP_PRESET.find(x=>x[0].test(nm))||[0].concat(SP_DEF)).slice(1),sk=/skirt/i.test(nm);
    let rad=Math.max(.05,Math.min(.5,r.shapeType===1?Math.min(r.width,r.height,r.depth):r.width));
    if(sk){ /* radio del nodo = grosor base + lo que la tela se mete hacia dentro respecto a la línea de huesos (hacia el eje de la cadera) */
      const a=skin.get(i);let inn=0;
      if(a&&b.parent){const H=bind(i),T=ch?bind(bones.indexOf(ch)):H.clone().add(new V3(0,-len,0)),Pc=bind(bones.indexOf(b.parent)),
        rh=new V3(H.x-Pc.x,0,H.z-Pc.z),sg=T.clone().sub(H),sl=sg.lengthSq()||1;
        if(rh.lengthSq()>1e-6){rh.normalize();
          for(let j=0;j<a.length;j+=3){const v=new V3(a[j],a[j+1],a[j+2]),t=Math.max(0,Math.min(1,v.clone().sub(H).dot(sg)/sl)),o=v.sub(H.clone().addScaledVector(sg,t)),d=-o.dot(rh);if(d>inn)inn=d}}}
      rad=Math.min(SKC.padMax,SKC.pad+SKC.padIn*inn)}
    return{b,ch,ax,len,rq:b.quaternion.clone(),sk,
      st:Math.min(pr[0]/1000/30*SP_FS,len/3),dr:pr[1]/100/30,gr:pr[2]/10000/30*SP_FS, /* constantes del solver del juego, la fuerza absoluta en unidades MMD */
      cosL:Math.cos(pr[3]*Math.PI/180),sinL:Math.sin(pr[3]*Math.PI/180),rad,pl:null,nx:null,
      cols:C.filter(c=>(r.groupTarget&(1<<c.g))&&(c.m&(1<<r.groupIndex))),T:new V3(),P:new V3(),H:new V3(),init:false,d:depth(b)}});
  S.sort((x,y)=>x.d-y.d);if(!S.length)return null;
  /* paneles de falda: cada cadena de huesos de falda que cuelga de la cadera (su primer hueso no cuelga de otro hueso de falda) */
  const SM=new Map(S.map(s=>[s.b,s]));for(const s of S)s.nx=s.ch&&SM.get(s.ch)||null;
  const tail=new Set(S.map(s=>s.nx).filter(Boolean)),P=[];
  for(const root of S){if(!root.sk||tail.has(root)||!root.b.parent)continue;
    const chain=[root];for(let x=root.nx;x&&chain.length<64;x=x.nx)chain.push(x);
    /* CalcSkirtOffsetAngle: asin(radio del último hueso / distancia raíz→punta) */
    const dist=chain.reduce((a,s)=>a+s.len,0),last=chain[chain.length-1];
    P.push({root,S:chain,R:new V3(),C:new V3(),ctr:new V3(),a:new V3(),n:new V3(),off:Math.asin(Math.min(1,last.rad/Math.max(dist,1e-3)))*180/Math.PI,pl:{n:new V3(),o:new V3()}})}
  /* rodillas y tobillos (SkirtController: _kneeL/_kneeR/_ankleL/_ankleR); sin ellos no hay plano y queda solo la colisión con las piernas */
  const f=(...rx)=>bones.find(b=>rx.some(x=>x.test(b.name)));
  const leg={kl:f(/^左(ひざ|膝)$/,/(^|[^a-z])(l|left)[_ .-]?(knee|calf|shin)|(knee|calf|shin)[_ .-]?(l|left)($|[^a-z])/i),
    kr:f(/^右(ひざ|膝)$/,/(^|[^a-z])(r|right)[_ .-]?(knee|calf|shin)|(knee|calf|shin)[_ .-]?(r|right)($|[^a-z])/i),
    al:f(/^左足首$/,/(^|[^a-z])(l|left)[_ .-]?ankle|ankle[_ .-]?(l|left)($|[^a-z])/i),
    ar:f(/^右足首$/,/(^|[^a-z])(r|right)[_ .-]?ankle|ankle[_ .-]?(r|right)($|[^a-z])/i),J:[null,null,null,null]};
  return{S,C,P,leg:(leg.kl||leg.kr)?leg:null}}
function stepSprings(it,dt){const sc=it.sc,sp=it.ph,ts=Math.max(.25,Math.min(2,dt*60)); /* timescale: 1 a 60 fps */
  it.w.updateMatrixWorld(true);_sI.copy(sc.matrixWorld).invert();
  for(const c of sp.C){_sM.multiplyMatrices(_sI,c.bone.matrixWorld);c.A.copy(c.a).applyMatrix4(_sM);c.B.copy(c.b).applyMatrix4(_sM)}
  skPanels(sp); /* planos de rodilla de cada panel de falda, con las piernas de este fotograma */
  for(const s of sp.S){const b=s.b,p=b.parent;
    b.quaternion.copy(s.rq);b.updateMatrixWorld(true); /* rest = rotación del padre (ya simulada) × InitLocalRotation */
    _sM.multiplyMatrices(_sI,b.matrixWorld);_sH.setFromMatrixPosition(_sM);_sQ.setFromRotationMatrix(_sM);
    const aim=_sA.copy(s.ax).applyQuaternion(_sQ); /* AimVector = rest · BoneAxis */
    if(!s.init||_sH.distanceToSquared(s.H)>SP_JUMP2){s.T.copy(_sH).addScaledVector(aim,s.len);s.P.copy(s.T);s.init=true}
    s.H.copy(_sH);
    /* SolveBone (60 fps): v = previa − actual */
    _sV.copy(s.P).sub(s.T);s.P.copy(s.T);
    if(_sV.lengthSq()<(s.len*.002)*(s.len*.002))_sV.set(0,0,0); /* reposo: sin micro-movimientos */
    const fx=s.st*aim.x+s.dr*_sV.x,fy=s.st*aim.y+s.dr*_sV.y-s.gr,fz=s.st*aim.z+s.dr*_sV.z,f=1.5*ts;
    _sN.set(s.T.x-_sV.x*ts+fx*f,s.T.y-_sV.y*ts+fy*f,s.T.z-_sV.z*ts+fz*f);
    spFix(_sN,_sH,s.len); /* vuelta a la longitud del hueso */
    _sC.copy(_sN); /* posición antes de colisionar */
    if(s.cols.length)spCollide(s,_sN,_sH);
    if(s.pl){spPlane(s,_sN,_sH);if(s.cols.length)spCollide(s,_sN,_sH)} /* plano de rodilla del panel, y de nuevo las piernas por si el plano empujó hacia ellas */
    /* límite de ángulo respecto al reposo (cono) */
    _sD.copy(_sN).sub(_sH).normalize();const cs=aim.dot(_sD);
    if(cs<s.cosL){_sR.copy(_sD).addScaledVector(aim,-cs);if(_sR.lengthSq()<1e-10)_sR.set(aim.y,-aim.x,0).normalize();else _sR.normalize();
      _sD.copy(aim).multiplyScalar(s.cosL).addScaledVector(_sR,s.sinL);_sN.copy(_sH).addScaledVector(_sD,s.len);
      if(s.cols.length)spCollide(s,_sN,_sH); /* la colisión tiene prioridad: si una pierna levanta la falda, la falda sube en vez de atravesarla */
      if(s.pl)spPlane(s,_sN,_sH)}
    s.P.add(_sN).sub(_sC); /* el empuje de colisión no cuenta como velocidad (evita rebotes continuos contra las piernas) */
    s.T.copy(_sN);
    /* FinalRotation: rotación más corta de aim a la nueva dirección, sobre la pose de reposo */
    _sD.copy(_sN).sub(_sH).normalize();
    _sM.multiplyMatrices(_sI,p.matrixWorld);_sQ2.setFromRotationMatrix(_sM).invert();_sD.applyQuaternion(_sQ2);
    _sR.copy(s.ax).applyQuaternion(s.rq);
    b.quaternion.setFromUnitVectors(_sR,_sD).multiply(s.rq);b.updateMatrixWorld(true)}}
function startPhys(it){try{it.ph=buildSprings(it.sc)}catch(e){it.ph=null;console.warn('Física MMD no disponible:',e);if(parent!==window)parent.postMessage({k:'mmd',phys:String((e&&e.message)||e),miss:[],bad:0},PMO)}}
function stepPhys(it,d){if(!it.w.visible)return;
  /* pasos FIJOS de 1/60 s (como el solver del juego, timescale = 1): con un paso variable la física se vuelve inestable por debajo de ~40 fps */
  try{if(it.pr){it.pr=0;for(const s of it.ph.S)s.init=false;it.acc=0}
    it.acc=Math.min((it.acc||0)+Math.min(d,.1),4/60);let n=0;
    while(it.acc>=1/60-1e-6&&n<4){stepSprings(it,1/60);it.acc-=1/60;n++}}
  catch(e){console.error('física',e);it.ph=null}}
