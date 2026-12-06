# Visor 3D musical

Visor 3D interactivo con música y letras sincronizadas, más un panel de administración para armar la escena y publicarla.

- **`admin.html`**: panel de administración (modelos, animaciones `.gma`, cámara, música y letras, publicar).
- **`index.html`**: el visor que ve el espectador. **Es un archivo generado**: lleva incrustados la configuración, los modelos y las animaciones, así que no se edita a mano.

## Estructura

```
visor3dmusical/
├── index.html                 Visor publicado (generado: código + datos incrustados)
├── admin.html                 Panel de administración (solo estructura HTML)
├── sw.js · manifest.webmanifest · icons/    PWA
├── music/                     Canciones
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
│       └── scene/             Escena 3D, en partes numeradas (00-imports … 11-main-loop; 05a-pmx-loader = modelos MMD)
│
└── tools/build.mjs            Ensamblador (Node 18+, sin dependencias)
```

## Cómo se usa

**Usar el panel o el visor:** abrí `admin.html` / `index.html` como siempre. No hace falta instalar nada. (three.js se carga desde un CDN, así que se necesita internet, igual que antes.)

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
