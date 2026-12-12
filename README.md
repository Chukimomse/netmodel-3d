# Modelador de redes 2D/3D (prototipo)

Editor web para diseñar infraestructura de red: muros en planta 2D que se levantan en 3D, racks, switches, routers, access points, cámaras, radioenlaces y cableado con longitudes calculadas.

## Requisitos
- Node.js 20 o superior (https://nodejs.org)
- Un editor (VS Code recomendado)

## Uso
```bash
npm install
npm run dev      # abre http://localhost:5173
npm run build    # genera dist/index.html (un solo archivo autocontenido)
```

## Funciones
- Muros en planta 2D que se levantan en 3D, con material (atenuación Wi‑Fi en dB)
- Catálogo de equipos y equipos propios creados a partir de una foto
- Conexiones UTP / fibra / radioenlace con longitud y avisos (90 m en cobre, línea de vista)
- Mapa de calor Wi‑Fi (modelo log‑distancia + pérdida por muro), pulso animado y rayos
- "Seleccionar lugar del mapa": recuadro sobre imagen satelital (Esri World Imagery) que pasa a ser el suelo a escala real, y edificios de OpenStreetMap extruidos en 3D
- Guardar / abrir en JSON, lista de materiales copiable a Excel

> El mapa satelital y la búsqueda necesitan internet y funcionan en la versión local (`npm run dev`).
> En el visor de artifacts de Claude las imágenes externas están bloqueadas.

## Estructura
- `src/types.ts` – modelo de datos del proyecto (muros, equipos, conexiones)
- `src/catalog.ts` – catálogo de equipos y especificaciones de cables
- `src/geometry.ts` – rutas de cable, longitudes, línea de vista, Fresnel
- `src/store.ts` – estado global (zustand), deshacer/rehacer, autoguardado
- `src/actions.ts` – acciones del editor (dibujar, colocar, conectar, borrar)
- `src/textures.ts` – texturas de los equipos y procesado de fotos
- `src/Scene.tsx` – escena 3D (react-three-fiber)
- `src/wifi.ts` – modelo de propagación Wi‑Fi y mapa de calor
- `src/MapPicker.tsx` – selector de lugar en el mapa satelital y edificios OSM
- `src/Labels.tsx` – etiquetas de tamaño fijo sobre el lienzo
- `src/Panels.tsx` – paneles: herramientas, propiedades, materiales, guardar/abrir

## Atajos
V seleccionar · W muro · C conectar · 2 / 3 cambiar vista · Supr borrar · Esc cancelar · Ctrl+Z / Ctrl+Y
