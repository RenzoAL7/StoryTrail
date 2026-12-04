# StoryTrail-HCI

Prototipo front-end de una plataforma de historias colaborativas ancladas a lugares reales de Lima. Es parte del proyecto final del curso Interacción Humano-Computador (Proyecto C: Plataforma de Narración Colaborativa y Espacial), Grupo 1.

Abres el mapa o escaneas el QR de un lugar, lees lo que ocurrió allí y aportas una continuación, incluso cuando el QR falla o no hay señal. Ese es el alcance de esta primera versión; las rutas entre lugares y los aportes con foto quedan como trabajo futuro (ver [Funciones ocultas](#funciones-ocultas)).

> Este repositorio contiene solo el front. No hay backend ni cuentas: los datos son simulados y se guardan en el navegador.

## Funcionalidades

- **Mapa como interfaz principal:** modos Leer y Crear sobre el mismo mapa, buscador, filtros y lista alternativa al mapa.
- **Lectura y colaboración:** capítulos, versiones, atribución y borradores guardados automáticamente.
- **Creación espacial:** anclar una historia en un punto del mapa y escribir en paradas abiertas (+).
- **Tema claro u oscuro (V2):** la app abre en claro. En **Tú** se puede elegir oscuro o, de forma opcional, **Según la hora**: claro desde las 8:00, atardecer desde las 17:00 y oscuro desde las 20:00, según el reloj del dispositivo.
- **Cambios de la V2 a partir de las entrevistas:** iconos en los filtros, tipo Recomendación, historias favoritas, el mapa recupera la vista al volver y el cartel QR explica quiénes somos y cómo funciona.
- **Tráfico simulado:** etiqueta junto a cada marcador, con botón para ocultarla. No usa datos reales.
- **QR con tolerancia a fallos:** código correcto, dañado o ajeno, ingreso manual, modo sin señal y cartel imprimible.

### Funciones ocultas

El código de las rutas narrativas (pestaña Rutas, recorrido, dibujar rutas, añadir paradas y líneas entre lugares) y de los aportes con foto sigue en el repositorio, pero está oculto porque quedó fuera del alcance de la evaluación. Para mostrarlo de nuevo, cambia a `true` el interruptor correspondiente en `src/config.ts`.

## Cómo ejecutarlo

Requiere Node.js 22 o superior.

```bash
npm install
```

```bash
npm run dev
```

Abre la dirección que muestra la terminal, normalmente <http://localhost:5173/>.

Para generar la versión de producción (carpeta `dist/`):

```bash
npm run build
```

## Despliegue

El prototipo se publica en <https://storytrail.renzoaguilar.dev>, en el clúster K3s de `RenzoAL7/K3s-Cortex`.

1. Un push a `main` que toque el front ejecuta `.github/workflows/deploy.yml`. Construye la imagen `ghcr.io/renzoal7/storytrail` (Nginx con los archivos de `dist/`) solo para ARM64, la prueba y la publica en GHCR.
2. El job `promote` copia `deploy/k3s` a `apps/storytrail` en K3s-Cortex, fija el digest de la imagen y hace un commit directo en `main`.
3. Argo CD (Application `storytrail-prod`) aplica ese commit. Para revertir, revierte ese commit en K3s-Cortex.

La V1 (tag `v1-estimulo`, la que se usó como estímulo) sigue disponible en <https://storytrail.renzoaguilar.dev/v1/>. La imagen la construye desde ese commit y la sirve en `/v1/`. Guarda sus datos en otra clave de `localStorage` (`storytrail.v1-estimulo`), así no se mezclan con los de la V2.

El job necesita el secreto `CORTEX_REPO_TOKEN` en este repositorio. Cloudflare termina HTTPS (modo SSL **Flexible**) y llega al Ingress `storytrail-dominio` por HTTP.

## Escenarios para pruebas de usabilidad

| Escenario | Cómo reproducirlo |
| --- | --- |
| Flujo central (T1, T3) | Abre Parque Kennedy desde el mapa o la lista, lee el capítulo, elige **Continuar aquí**, escribe al menos 30 caracteres y publica. |
| Paradas abiertas | Abre Puente de los Suspiros o Parque de la Reserva, marcados con **+**. |
| Versiones de una historia | Abre Bajada de Baños y cambia entre sus dos versiones. |
| Fallos de QR | En `#/moderador`, elige QR correcto (y el lugar), dañado o ajeno. Luego el participante toca **Escanear cartel** en **Escanear**. |
| Código manual | En **Escanear**, escribe un código como `ST-KEN1`, `ST-AMO2` o `ST-OLI5`. |
| Sin señal | Actívalo en `#/moderador`. Lo que se publique queda pendiente hasta desactivarlo. |

### Pantalla del moderador

Los controles de prueba no aparecen en la app que ve el participante. Quien dirige la sesión abre `https://storytrail.renzoaguilar.dev/#/moderador` (o `#/moderador` en local), que no está en la barra de navegación. Desde ahí:

- Prepara el próximo escaneo simulado.
- Activa o desactiva la falta de señal.
- Muestra u oculta la sugerencia del mapa que explica el signo **+**. Viene oculta para medir si los marcadores se entienden sin ayuda (RQ2).
- Reinicia los datos entre participantes. Se conservan el escaneo y la sugerencia elegidos.

### Links por tarea

Si cada participante usa su propio celular, envíale un link por tarea, de uno en uno y en orden. Cada link prepara su escenario y abre el mapa.

| Tarea | Link | Qué prepara |
| --- | --- | --- |
| T1 | <https://storytrail.renzoaguilar.dev/#/tarea/1> | Reinicia los datos (borra lo anterior) |
| T2 | <https://storytrail.renzoaguilar.dev/#/tarea/2> | Sin cambios en los datos |
| T3 | <https://storytrail.renzoaguilar.dev/#/tarea/3> | QR correcto en Parque Kennedy |
| T4 | <https://storytrail.renzoaguilar.dev/#/tarea/4> | QR dañado en Parque del Amor |
| T5 | <https://storytrail.renzoaguilar.dev/#/tarea/5> | Sin señal simulada |

Deben abrirse todos en el mismo navegador del mismo celular, cerrando la pestaña anterior.

## Tecnologías

React, TypeScript, Vite, Leaflet con mapas de OpenStreetMap y `qrcode` para generar los carteles.

## Estructura

```text
src/
├── components/   Mapa y componentes compartidos
├── data/         Historias y autores de ejemplo
├── lib/          Versiones, distancias y navegación
├── panels/       Pantallas de la aplicación
├── state/        Estado y persistencia en el navegador
├── App.tsx       Composición general y navegación
├── config.ts     Interruptores de funciones ocultas
└── styles.css    Sistema visual
```

## Limitaciones

- La cámara QR y el GPS están simulados.
- El conflicto simulado entre autores está desactivado, porque quedó fuera del alcance de la evaluación. El código sigue disponible: basta con añadir `conflictDemo: true` a un lugar en `src/data/seed.ts`.
- Las historias y autores son contenido de ejemplo. No son datos de investigación.
- Las coordenadas son aproximadas.
- Los mapas de OpenStreetMap se usan para pruebas. Un despliegue con tráfico real necesitaría otro proveedor.

## Uso de IA generativa

El código inicial del prototipo se generó con asistencia de Claude (Anthropic). El uso de IA se declara también en la metodología del informe del proyecto.
