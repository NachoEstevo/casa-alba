<div align="center">

# Casa Alba

**Recorrido Arquitectónico 3D Interactivo & Configurador de Materiales en Tiempo Real**

[![Three.js](https://img.shields.io/badge/Three.js-0.181-black?style=flat-square&logo=threedotjs)](https://threejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.2-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![N8AO](https://img.shields.io/badge/Post--FX-N8AO-1f2937?style=flat-square)](https://github.com/N8python/n8ao)
[![Blender](https://img.shields.io/badge/Lightmapping-Blender_Cycles-E87D0D?style=flat-square&logo=blender&logoColor=white)](https://www.blender.org/)

*Demo comercial inmobiliaria: explorá una residencia costera en primera persona o vista aérea, alterná atmósferas de luz natural y personalizá terminaciones arquitectónicas y mobiliario directamente sobre la escena 3D.*

<br />

<img src="docs/images/hero-menu.jpg" alt="Menú de entrada de Casa Alba sobre el living principal al atardecer" width="100%" />

</div>

---

## Galería en Vivo

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/living-golden.jpg" alt="Interior principal de Casa Alba al atardecer con pines interactivos" width="100%" />
      <p align="center"><strong>Atardecer (Golden Hour)</strong><br /><sub>Luz cálida rasante, estufa encendida y pines interactivos 3D sobre mobiliario y terminaciones.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/images/living-day.jpg" alt="Living e ingreso solar de día con sombras proyectadas por la pérgola" width="100%" />
      <p align="center"><strong>Luz de Día</strong><br /><sub>HDRI matinal, sombras geométricas de la pérgola sobre el piso de travertino y vista al estudio.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/images/night-mood.jpg" alt="Vista nocturna con cielo estrellado e iluminación cálida interior" width="100%" />
      <p align="center"><strong>Modo Noche</strong><br /><sub>Cúpula estrellada sobre el océano, tiras LED cálidas arquitectónicas y pileta iluminada.</sub></p>
    </td>
    <td width="50%">
      <img src="docs/images/dollhouse.jpg" alt="Vista aérea tipo maqueta 3D con planta completa y etiquetas por ambiente" width="100%" />
      <p align="center"><strong>Maqueta 3D (Ver desde arriba)</strong><br /><sub>Vista cenital interactiva de toda la planta, ambientes etiquetados, deck de madera y pileta infinita.</sub></p>
    </td>
  </tr>
</table>

---

## Características Principales

- **Navegación Dual (`Entrar` / `Ver desde arriba`)**: Recorrido fluido en primera persona con clic en el piso + mirada libre con mouse, o vista maqueta orbital con acceso directo a cada ambiente.
- **3 Atmósferas Lumínicas en Tiempo Real (`T`)**: Transición instantánea entre **Día**, **Atardecer** y **Noche**, combinando lightmaps horneados en Blender Cycles con HDRIs dedicados y `SkyDome` dinámico.
- **Configurador Diegético 3D (`H`)**: Pines espaciales integrados en la arquitectura (`SpatialPins`, `FloatingSwatchArc`, `StyleTotems`, `WallDimmer`) para cambiar acabados (travertino romano, roble francés espiga, piedra pizarra, maderas y textiles) y variantes de mobiliario en tiempo real.
- **Shaders & Post-Procesado a Medida**:
  - `ArchitecturalPBR`: relieve arquitectónico y juntas de baldosas a escala real.
  - `WaterCaustics` & `PortalMirror`: agua animada en pileta infinita y reflejos en tiempo real.
  - `N8AO`: oclusión ambiental de alto contraste con perfiles de calidad ajustables por URL (`?quality=ultra|balanced|performance` y `?preset=...`).
- **Audio Espacial (`VillaAudio`)**: Paisaje sonoro ambiental sintetizado con Web Audio API activable desde el HUD.

---

## Controles y Atajos

| Control / Atajo | Acción |
| :--- | :--- |
| **Clic en el piso** / **`W A S D`** | Caminar / desplazarse por la residencia |
| **Mouse libre** | Explorar la vista de la cámara en primera persona |
| **Clic en pines 3D** | Seleccionar terminaciones y variantes de mobiliario |
| **`T`** | Alternar luz (**Día** / **Atardecer** / **Noche**) |
| **`H`** | Mostrar u ocultar opciones interactivas en escena |
| **`Esc` / Menú** | Abrir el selector principal o cambiar a Maqueta 3D |

---

## Ejecución Local y Deploy

Requisitos: **Node.js 18+**.

```bash
cd app
npm install
npm run dev
```

Para generar el build de producción:

```bash
cd app
npm run build
npm run preview
```

> [!TIP]
> Para desplegar en **Vercel**, **Netlify** o **Cloudflare Pages**, configurá `app` como **Root Directory**, `npm run build` como **Build Command** y `dist` como **Output Directory**.

---

## Estructura del Repositorio

```text
casa-alba/
├── app/                     # Aplicación web Three.js + Vite
│   ├── src/
│   │   ├── audio/           # Audio ambiental Web Audio (VillaAudio)
│   │   ├── configurator/    # Catálogo de materiales, estado y coreografía
│   │   ├── diegetic/        # Pines 3D, arcos de swatches y tótems de estilo
│   │   ├── engine/          # Renderer, cámara, PostPipeline (N8AO)
│   │   ├── shaders/         # ArchitecturalPBR, WaterCaustics, DissolveMaterial
│   │   └── world/           # Carga de escena, SkyDome, espejos y dinámicos
│   ├── public/              # Modelos GLB optimizados, lightmaps .png y texturas WebP
│   ├── index.html
│   └── vite.config.js
├── blender/                 # Scripts paramétricos de arquitectura, mobiliario y bake
├── tools/                   # Descarga de assets fuente y optimización de texturas web
└── docs/images/             # Capturas usadas en este README
```

> [!NOTE]
> Las fuentes pesadas sin comprimir (`assets_raw/`, ~1.3 GB) y archivos de proyecto `.blend` están excluidos vía [`.gitignore`](.gitignore) para mantener el repositorio ágil y listo para clonarse o desplegarse en la web.
