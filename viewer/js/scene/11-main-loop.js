/* Escena 3D · redimensionado, bucle de render y aviso de listo (se concatena con las demás partes de scene/ en un único módulo; ver README) */
function rs(){R.setSize(innerWidth,innerHeight,false);maskRT.setSize(Math.max(1,Math.floor(innerWidth*R.getPixelRatio()*maskScale)),Math.max(1,Math.floor(innerHeight*R.getPixelRatio()*maskScale)));outlineUniforms.texel.value.set(1/maskRT.width,1/maskRT.height);toonUpdate();cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
addEventListener('resize',rs);rs();apply();
/* Calidad adaptativa: si los FPS se mantienen bajos se reduce la resolución interna (de 0,25 en 0,25 hasta 1×); nunca vuelve a subir, para no oscilar. No actúa en el panel de administración. */
let pxr=R.getPixelRatio(),fpsT=0,fpsN=0;const qT0=performance.now();
function adaptQuality(raw){if(edit||raw>.5||performance.now()-qT0<5000||pxr<=1)return;
  fpsN++;fpsT+=raw;if(fpsT<2)return;const fps=fpsN/fpsT;fpsN=0;fpsT=0;
  if(fps<38){pxr=Math.max(1,pxr-.25);R.setPixelRatio(pxr);rs()}}
R.setAnimationLoop(()=>{const raw=clock.getDelta(),d=Math.min(raw,.1);adaptQuality(raw);stepCam(performance.now());if(++fsC%20===0)try{fitShadow()}catch(_){}for(const i in items){const it=items[i];if(it.mx)it.mx.update(d);if(it.ph)stepPhys(it,d)}ctl.update();renderWithOutline()});
if(parent!==window)parent.postMessage({k:'ready'},PMO);
