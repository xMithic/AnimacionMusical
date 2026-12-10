# Visor 3D musical

Visor 3D interactivo con música y letras sincronizadas, más un panel de administración para armar la escena y publicarla.

- **`admin.html`**: panel de administración (modelos, animaciones `.gma`, cámara, música y letras, publicar).
- **`index.html`**: el visor que ve el espectador. **Es un archivo generado**: lleva incrustados el código, la configuración y las animaciones; los modelos viven en `models/` (salvo que publiques con «Incrustar modelos»). No se edita a mano.

## Estructura

```
visor3dmusical/
├── index.html                 Visor publicado (generado: código + datos incrustados)
├── admin.html                 Panel de administración (solo estructura HTML)
├── sw.js · manifest.webmanifest · icons/    PWA
├── models/                    Modelos publicados (.zip/.glb); los escribe «Publicar»
├── music/                     Canciones
├── vendor/three/              (opcional) three.js local, ver «three.js sin CDN»
├── tests/                     Tests (node --test)
│
├── admin/                     Código del panel (se carga directo, sin compilar)
│   ├── css/admin.css
│   └── js/
│       ├── 00-viewer-template.js   GENERADO: plantilla del visor (no editar)
│       ├── 01-auth.js              acceso con contraseña
│       ├── 02-state.js             configuración por defecto y estado
│       ├── 03-model-import.js      .gltf/.zip → .glb · empaquetado nativo de .pmx/.pmd (sin conversión)
│       ├── 04-audio-tags.js        lector de ID3 / FLAC
│       ├── 05-lyrics-service.js    búsqueda de letras (LRCLIB)
│       ├── 06-audio-helpers.js     calibración de sincronía y utilidades de .lrc
│       ├── 07-music-tracks.js      canciones y carpeta music/
│       ├── 08-music-panel.js       bloque «Música & Letra» del panel
│       ├── 09-gma-reader.js        lector de .gma (Garry's Mod)
│       ├── 10-anim-library.js      biblioteca de animaciones
│       ├── 11-panel-render.js      créditos y render del panel
│       ├── 12-preview-sync.js      comunicación con la vista previa
│       ├── 13-folder-models.js     carpeta de trabajo y alta de modelos
│       ├── 14-events.js            eventos del panel
│       ├── 15-publish.js           generar, descargar y publicar index.html
│       └── 16-boot.js              arranque
│
├── viewer/                    Código fuente del visor (se ensambla con el build)
│   ├── template.html          Esqueleto con marcadores {{inline:…}}
│   ├── css/                   01-base · 02-lyrics · 03-start-overlay · 04-hud · 05-theme-editorial
│   └── js/
│       ├── lyrics.js          Motor de letras (window.LYR)
│       └── scene/             Escena 3D, en partes numeradas (00-imports … 11-main-loop; 05a-pmx-loader = modelos MMD · 05b-skirt-physics = física de pelo/cola/falda)
│
└── tools/
    ├── build.mjs              Ensamblador + validación de sintaxis (Node 18+, sin dependencias)
    ├── serve.mjs              Servidor local con Range/ETag (npm run serve)
    ├── compress-audio.mjs     Recomprime los .mp3 de music/ (necesita ffmpeg)
    ├── vendor.mjs             Copia three.js a vendor/ (npm run vendor)
    └── hooks/pre-commit       Comprueba el build antes de cada commit (npm run hooks)
```

## Cómo se usa

**Usar el panel o el visor:** `npm run serve` y abrí `http://localhost:8080/admin.html` o `/index.html`. Con `file://` (doble clic) el panel funciona, pero el visor **sin incrustar** no puede leer `models/` (el navegador lo bloquea): para eso publicá con «Incrustar modelos» o usá «Descargar copia». three.js se carga desde un CDN salvo que uses `npm run vendor`.

**Comandos:** `npm run build` · `npm run check` · `npm test` · `npm run serve` · `npm run audio` · `npm run vendor` · `npm run hooks`.

**Editar el panel (`admin/`):** modificá el archivo que corresponda y recargá. Los archivos se cargan en orden numérico y comparten el mismo ámbito global, igual que cuando era un solo `<script>`: por eso el orden en `admin.html` importa.

**Editar el visor (`viewer/`):** modificá el archivo y ejecutá:

```
node tools/build.mjs
```

Eso actualiza dos cosas: la plantilla que usa el panel (`admin/js/00-viewer-template.js`) y el código de `index.html`, **conservando tal cual** la configuración, los modelos y las animaciones que ya tiene incrustados. Con `node tools/build.mjs --check` solo se comprueba que todo esté al día.

Las partes de `viewer/js/scene/` y `viewer/css/` se concatenan en orden alfabético dentro de un único módulo / una única hoja de estilos; por eso llevan prefijo numérico y no son módulos ES independientes. El orden de los CSS también importa (el tema editorial sobrescribe a los anteriores).

## Modelos .pmx / .pmd (MMD) — nativos, sin conversión

Además de `.glb`/`.gltf`/`.zip`, el visor abre **`.pmx` y `.pmd` directamente** con `MMDLoader` de three.js. No se convierte nada: los bytes del `.pmx` se conservan tal cual.

- **Carpeta de trabajo:** deja el `.pmx` (en la raíz o en una subcarpeta) con sus texturas en las mismas rutas relativas que usa el modelo (por ejemplo `Texture2D/…`). El panel lo lista junto a los `.glb`.
- **Archivo suelto:** «Añadir archivo suelto» admite un `.pmx` y, seleccionadas a la vez, sus texturas; o un `.zip` que contenga el `.pmx` y sus texturas.
- **Texturas y color:** muchos modelos MMD tienen el material en blanco y **todo el color sale de las texturas**. Si una no se encuentra en la ruta exacta, el panel la busca por nombre en toda la carpeta del proyecto. Las que sigan sin aparecer se ven blancas y el panel (sección Escena) lo avisa con sus nombres.
- **Publicar:** con «Incrustar modelos» el `.pmx` y sus texturas viajan dentro de `index.html` (como un ZIP sin comprimir). Sin incrustar, `index.html` apunta al `.pmx` de la carpeta y `MMDLoader` resuelve las texturas relativas a él.
- **Color:** los materiales MMD van fuera del tone mapping ACES y con una base de color propia (textura × 0.3), porque con la luz de la escena (pensada para `.glb`) se veían grises y apagados. Se ajusta en `mmdLook`.
- **Escala y orientación:** 1 unidad MMD = 8 cm (el modelo queda en metros) y mira a +Z, igual que el resto.
- **Bailes (.gma):** los huesos MMD (`センター/グルーブ`, `上半身`, `左腕`, `右ひじ`, `左人指１`…) se reconocen en `viewer/js/scene/05-retarget.js` (`clsJP`), así que los bailes se reasignan igual que a un `.glb`. Si hay `センター` y `グルーブ`, la cadera es `グルーブ`.
- **Física:** propia, sin librerías externas ni internet. El `.pmx` trae cuerpos rígidos tipo Bullet; en vez de simularlos con un motor de cuerpos rígidos (que atraviesa la falda por las piernas y dispara el pelo) se usa la misma idea que el CySpring del juego: cada hueso dinámico es un segmento de **longitud fija** que busca su pose de reposo, conserva inercia, cae con la gravedad, no se dobla más de un ángulo límite (pelo 18°, falda 16°, orejas 9°, pecho 8°, cola 75°) y **colisiona con las cápsulas/esferas de piernas y pelvis del propio `.pmx`** (respetando sus grupos de colisión). Por construcción no puede explotar; si la animación da un salto (bucle, cambio de baile) la cadena se recoloca sola. Código: `buildSprings`/`stepSprings` en `viewer/js/scene/05a-pmx-loader.js`; ajustes por tipo en `SP_PRESET`.
- **No incluido:** IK, huesos de torsión (`捩`) y huesos «D»/de concesión (`足D`…), ni morphs/VMD. Los modelos que mueven las piernas solo con huesos `…D` no se animarán hasta añadir esa parte.

## Flujo de publicación

1. Abrir `admin.html`, elegir la carpeta del proyecto y armar la escena.
2. **Publicar** escribe `index.html` en esa carpeta (o lo descarga si no elegiste carpeta), usando la plantilla del visor.

## Peso, caché y modo offline (PWA)

- **Publicar sin incrustar (por defecto):** los modelos se guardan en `models/` byte a byte y `index.html` solo guarda la ruta (pesa cientos de KB en vez de decenas de MB). Al reabrir un `index.html` así, el panel recupera los modelos desde `models/` de la carpeta elegida (o por `fetch` si se sirve por http).
- **Incrustar modelos:** archivo único, cómodo para enviar, pero +33 % de peso (base64) y nada se cachea por separado.
- **Audio:** hasta pulsar ENTRAR solo se piden los metadatos; la descarga completa empieza al entrar. `npm run audio` baja los MP3 a 160 kbps.
- **Service worker (`sw.js`):** solo gestiona `index.html`, manifest, iconos, `models/`, `music/`, `vendor/` y three.js del CDN (nunca `admin.html`). Red primero para lo editable, caché primero para three.js y música (con peticiones Range). Con el visor cargado, la página le pasa sus URL y queda listo para abrir sin conexión desde la 2.ª visita. Al cambiar su lógica, sube `VER` en `sw.js`.
- **Calidad adaptativa:** si los FPS se mantienen bajos, el visor baja solo la resolución interna (hasta 1×). No actúa en el panel.

## three.js sin CDN

`npm install && npm run vendor` copia a `vendor/three/` solo los archivos que el visor importa (siguiendo sus `import`) y activa `"visor3d": {"three": "local"}` en `package.json`. `node tools/build.mjs --cdn` vuelve al CDN. Sin red, el visor muestra un mensaje de error en vez de quedarse cargando.

## Seguridad del panel

La contraseña de `admin.html` es una barrera **cosmética**: el hash SHA-256 viaja en un archivo público y se puede saltar con las herramientas del navegador. El panel no tiene servidor ni secretos (publica escribiendo en tu carpeta local). Si necesitas protegerlo de verdad, hazlo en el hosting (Cloudflare Access, autenticación básica…). Los mensajes con la vista previa usan el origen concreto (no `'*'`) y comprueban `event.source`.

## Tests

`npm test` ejecuta, sin dependencias: lógica del service worker (caché, Range, bug de `admin.html`), publicación y reapertura de modelos del panel (con una carpeta simulada) y comprobaciones del build. La validación de sintaxis de todo el código concatenado corre en cada `build`.
