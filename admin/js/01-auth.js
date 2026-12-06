/* Acceso — pantalla de contraseña del panel (hash SHA-256), helper $ y pantalla de login.
   OJO: es una barrera «cosmética». El hash viaja en este mismo archivo público y cualquiera puede saltarse la pantalla con las herramientas del navegador.
   El panel no tiene servidor ni secretos (publica escribiendo en TU carpeta local), así que esto solo evita curiosos. Si necesitas protección real,
   ponla en el hosting (Cloudflare Access, autenticación básica del servidor, etc.). */
const PASS_HASH='8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918';
/* SHA-256 con la API nativa del navegador (requiere https:// o localhost; con file:// también funciona) */
async function sha(m){if(!(window.crypto&&crypto.subtle))throw new Error('crypto.subtle no disponible');
const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(m));return[...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,'0')).join('')}
const $=id=>document.getElementById(id);
$('go').onclick=async()=>{try{if((await sha($('pw').value))===PASS_HASH)$('L').remove();else $('le').textContent='Contraseña incorrecta'}catch(e){$('le').textContent='Abre el panel desde https:// o http://localhost: el navegador bloquea el cifrado en conexiones no seguras.'}};
$('pw').onkeydown=e=>{if(e.key==='Enter')$('go').click()};
