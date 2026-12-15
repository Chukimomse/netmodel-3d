# Escáner tipo LiDAR con el celular (prototipo)

El celular hace de sensor: envía por Wi-Fi a la PC lo que ve su cámara y hacia dónde apunta (giroscopio). La PC calcula la profundidad de cada imagen con una red neuronal (Depth Anything V2) y va armando una nube de puntos 3D y un mapa visto desde arriba, como el de un LiDAR. Lo que sobresale de la mesa (monitor, PC, taza, teclado) se marca como obstáculo con su tamaño, altura y distancia.

No hace falta un celular con LiDAR: funciona con la cámara normal de cualquier iPhone o Android.

## Cómo usarlo

Requisitos: Node.js 20 o superior en la PC, y que la PC y el celular estén en el mismo Wi-Fi.

```bash
cd scanner
npm install
npm start
```

1. En la PC abre **http://localhost:8080/viewer.html**. La primera vez descarga el modelo (unos 25 MB) desde Hugging Face.
2. En el celular escanea el código QR que aparece en el visor, o escribe la dirección `https://<IP-de-la-PC>:8443/phone.html` que muestra la consola.
3. El celular avisará que el certificado no es de confianza (es uno local, creado por el servidor). En Safari: *Mostrar detalles → Visitar este sitio web*. En Chrome: *Configuración avanzada → Continuar*.
4. Pulsa **Permitir cámara y sensores** y acepta los dos permisos.
5. Empieza **mirando la mesa de frente**, pulsa **Iniciar escaneo** y gira despacio sobre tu lugar (unos 10° por segundo), con el celular vertical y un poco inclinado hacia la mesa. El anillo verde del celular muestra qué parte ya está escaneada.

En el visor elige la **Regla**:

- **La mesa (escritorio)**: para escanear lo que hay sobre el escritorio. Pon en *Celular sobre la mesa* a qué altura tienes el celular por encima del escritorio (unos 40 cm).
- **El piso (habitación)**: para escanear el cuarto. Pon en *Celular sobre el piso* a qué altura tienes el celular (sentado en una silla de ruedas, unos 110 cm).

Con ese dato el programa mide en centímetros reales. Mantén el celular inclinado unos 20 a 30° hacia abajo para que la regla siempre se vea; si está muy horizontal, el celular te avisa.

**Control de escala**: si se ven el piso y el techo, el visor mide la altura del cuarto (o a qué altura está la mesa del piso). Si no cuadra con un cuarto de unos 2.5 m o una mesa de unos 75 cm, muestra "escala dudosa" y un botón **Corregir escala**.

Para probar sin celular pulsa **Probar con escena de ejemplo**: simula un cuarto con un escritorio (monitor, PC, taza y teclado) y pasa por el mismo cálculo que los datos reales. Con la regla "piso" da una vuelta completa por el cuarto.

## Qué hace cada parte

| Archivo | Qué hace |
| --- | --- |
| `server.mjs` | Servidor local: HTTPS para el celular (obligatorio para cámara y giroscopio), HTTP para la PC, y un WebSocket que pasa los fotogramas del celular al visor. |
| `public/phone.html`, `phone.js` | Página del celular: captura la cámara (320 px, unas 3 a 5 imágenes por segundo) y la orientación, y las envía. Espera a que la PC termine cada imagen para no acumular retraso. |
| `public/viewer.html`, `viewer.js` | Visor de la PC: modelo de profundidad en el navegador (usa la GPU si hay WebGPU), nube 3D con three.js, mapa tipo LiDAR y lista de obstáculos. |
| `public/fusion.js` | La matemática: orientación del celular → dirección en el espacio, profundidad relativa → metros, nube de vóxeles, detección de la mesa y agrupación de obstáculos. |
| `public/demo.js` | Escena de ejemplo para probar sin celular. |
| `test/` | Pruebas (`npm test`). |

## Cómo mide las distancias

Depth Anything dice qué está más cerca o más lejos, pero no en metros, y su escala cambia en cada imagen. Para pasar a metros:

1. **La mesa como regla.** Si el celular está a 40 cm sobre la mesa y sabemos hacia dónde apunta, sabemos a qué distancia debería estar cada punto de la mesa en la imagen. Con eso se despejan la escala y el desplazamiento de esa imagen.
2. **Lo ya escaneado.** Cada imagen nueva se alinea con la nube que ya existe. Así no se pierde la escala cuando se mira a un costado y no se confunde el piso con la mesa.
3. Si no hay ninguna de las dos referencias (por ejemplo, apuntando al techo), la imagen se omite.

## Límites de este prototipo

- Supone que giras en tu lugar: no tiene en cuenta que el celular se desplaza unos centímetros al girar.
- El rumbo del giroscopio puede desviarse unos grados en escaneos largos. Si la nube se "duplica", pulsa **Borrar escaneo** y vuelve a empezar mirando la mesa.
- Si la regla elegida no es la que se ve (por ejemplo, regla "mesa" pero apuntas al piso), la escala sale mal. El control de escala lo detecta cuando ve piso y techo, o mesa y piso.
- No reconoce qué es cada objeto: solo dice que hay algo, de qué tamaño y dónde.
- Las superficies brillantes, negras o transparentes (pantallas apagadas, vidrio) confunden al modelo.

## Exportar

- **Descargar nube (.ply)**: se abre en MeshLab, CloudCompare o Blender.
- **Descargar obstáculos (.json)**: tamaños y posiciones en metros, para usarlos luego en el modelador de redes.
