/* Vista previa — envío de configuración y buffers al iframe del visor */
/* Origen de destino de los mensajes al visor: el del panel si se sirve por http(s); con file:// el iframe tiene origen opaco («null») y Chrome descarta cualquier otro destino que no sea '*' */
const PMO=/^https?:$/.test(location.protocol)&&location.origin!=='null'?location.origin:'*';
/* Documento del visor vacío para la vista previa (la config real llega luego por postMessage) */
const previewDoc=()=>TPL.replace(/\/\*TITLE\*\//g,'Visor 3D').replace('/*CFG*/','{}').replace('/*MODELS*/','{}').replace('/*ANIMS*/','{}');
let pq=0;
function push(){if(!ready||pq)return;pq=requestAnimationFrame(()=>{pq=0;pushNow()})}
function pushNow(){if(!ready)return;const lb=libPayload();if(lb)$('F').contentWindow.postMessage({k:'lib',lib:lb},PMO);
const b={};st.models.forEach(m=>{if(!sent.has(m.id)&&bufs[m.id]){b[m.id]=bufs[m.id].slice(0);sent.add(m.id)}});
$('F').contentWindow.postMessage({k:'cfg',cfg:st,buffers:b,music:mUrl},PMO)}
const pm=m=>$('F').contentWindow.postMessage(m,PMO);
