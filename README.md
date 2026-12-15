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

## Escáner con el celular (prototipo)
La carpeta [`scanner/`](scanner/README.md) tiene un prototipo aparte: el celular envía cámara y giroscopio a la PC, que dibuja una nube de puntos y un mapa de obstáculos tipo LiDAR del escritorio. Se ejecuta con `cd scanner && npm install && npm start`.

## Funciones
- Muros en planta 2D que se levantan en 3D, con material (atenuación Wi‑Fi en dB)
- Muros con imán estilo draw.io: paso configurable, extremos, bordes de muro, guías de alineación y 0/45/90°; extremos editables arrastrando
- Catálogo por categorías desplegables con variantes (racks por U, switches 8/16/24/48, routers, bandejas 1/2/3U, UPS, cámaras bullet/domo, NVR, oficina) y encaje físico: a la pared y dentro del rack
- Rotación con manija en la escena (15°, Shift libre) o tecla R
- Zona de visión de cámaras sobre el piso (zona ciega, reconocimiento, detección) cortada por muros
- Conexiones puerto a puerto (RJ45 y SFP) con asignación automática o manual, ruta del cable desde el puerto por el organizador del rack y la bandeja, recomendaciones de cable y avisos (90 m en cobre, línea de vista)
- Rack con rieles de 19", bandejas y montaje sobre bandeja o atornillado; puertos ocupados visibles en el frente
- Navegación: zoom hacia el cursor, círculo de pivote, controles en pantalla y flechas del teclado, doble clic en el piso para ir ahí, Centrar (F), buscador de equipos
- Racks con puerta que se abre al hacer doble clic; clic directo en un puerto del frente para cablear
- Arrastre exacto desde el punto agarrado; los muros detienen el equipo y se cruzan en el segundo intento
- Dibujo de pisos (losas poligonales) y muros por nivel (planta baja, piso 2, piso 3)
- Escritorio con PC, piso y techo opcionales
- Mapa de calor Wi‑Fi (modelo log‑distancia + pérdida por muro), pulso animado y rayos
- Plano de fondo a escala (subir imagen). El selector de mapa satelital (`src/MapPicker.tsx`) está desactivado por ahora
- Guardar / abrir en JSON, lista de materiales copiable a Excel
- Arrastrar equipos desde la librería a la escena: si se sueltan sobre un rack (aunque sea en su interior vacío) se montan en la U apuntada; rack lleno = aviso con recomendación de rack más grande
- Mapa de posiciones U en el panel derecho para mover un equipo a otra U
- Accesorios de rack (patch panel 24/48, ODF, organizadores 1U/2U), servidores 1U/2U/4U y mini PC
- Superficies válidas de montaje (`src/mounting.ts`): AP en techo o muro, cámara bullet en muro, rack en piso o muro, equipos de 19" en rack/escritorio/piso
- Latiguillos cortos dentro del mismo rack (largo comercial), cables por el muro más cercano siguiendo las esquinas, LED de actividad que parpadean en puertos conectados
- Dibujar: menú Muro / Piso / Techo; los puntos caen siempre en la cuadrícula; losas y techos apoyados sobre los muros; el techo agrega luces movibles y se vuelve translúcido visto desde arriba
- Joystick de navegación semitransparente al centro de la escena (solo actúa al arrastrar dentro del círculo; se oculta al usar otra herramienta) y Esc suelta cualquier herramienta
- Patch panel real: el cableado horizontal entra por la parte trasera y del frente sale el latiguillo al switch (mismo número de puerto); los latiguillos pasan por el organizador que haya entre ambos, que brilla al cablear o al seleccionar el cable
- Etiquetas que no se enciman: al alejar se ocultan las que chocan y reaparecen al acercar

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
- `src/Tools3D.tsx` – cuadrícula adaptable, manija de rotación, manijas de muro, visión de cámaras
- `src/ports.ts` – puertos de cada equipo, asignación automática y recomendaciones
- `src/Models.tsx` – modelos 3D de rack, bandeja, montaje y escritorio
- `src/Rooms.tsx` – piso y techo por edificio
- `src/Labels.tsx` – etiquetas de tamaño fijo sobre el lienzo, sin encimarse
- `src/mounting.ts` – reglas de montaje (rack, muro, techo, piso, escritorio)
- `src/Joystick.tsx` – joystick de navegación
- `src/Panels.tsx` – paneles: herramientas, propiedades, materiales, guardar/abrir

## Atajos
V seleccionar · W muro · C conectar · R girar 90° (Shift+R al revés) · F centrar · 2 / 3 cambiar vista · Supr borrar · Esc soltar la herramienta · Ctrl+Z / Ctrl+Y
