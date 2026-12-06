/* Escena 3D · imports (three.js desde CDN vía importmap) (se concatena con las demás partes de scene/ en un único módulo; ver README) */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MMDLoader} from 'three/addons/loaders/MMDLoader.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
/* Sin WebGL no hay escena: se avisa en vez de dejar la pantalla de inicio colgada */
const GL_OK=(()=>{try{const c=document.createElement('canvas'),g=c.getContext('webgl2')||c.getContext('webgl');if(!g)return false;const x=g.getExtension('WEBGL_lose_context');if(x)x.loseContext();return true}catch(_){return false}})();
if(!GL_OK){fatal('Este dispositivo o navegador no admite WebGL, necesario para ver la escena 3D. Prueba con otro navegador o activa la aceleración por hardware.');throw new Error('WebGL no disponible')}
