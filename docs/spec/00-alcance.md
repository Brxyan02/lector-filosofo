# 00 — Alcance

## Qué es

Una app de Android para escuchar libros en PDF con voz de narrador, con sentimiento y no como lector robótico. El usuario sube un PDF, elige capítulos y el servidor, que corre en su PC, genera el audio por adelantado. El celular descarga el audio y lo reproduce sin el PC, también con la pantalla bloqueada.

Proyecto de portafolio: debe poder demostrarse en un celular real, sin pagar servicios.

## Qué entra en la primera versión

- Biblioteca de libros con el avance de cada uno.
- Añadir un libro desde un PDF con texto seleccionable.
- Limpieza automática del texto: quitar encabezados, pies, números de página y unir renglones cortados.
- Elegir en Ajustes, de forma global, qué partes se leen además del contenido principal (prefacio, prólogo, introducción, notas, agradecimientos y otros).
- Generación por adelantado configurable: el PC genera el audio por bloques por delante del punto de escucha.
- Menú lateral, biblioteca en cuadrícula con favoritos y libros en escucha, portadas y perfil local con estadísticas.
- Barra de progreso con cortes entre partes y tramos aún no generados.
- Narración con una voz de IA ejecutada en el PC. Una sola voz al inicio; la lista de voces queda preparada para añadir más.
- Descargar el audio al celular y escucharlo sin el PC.
- Reproductor con pausa, saltos, velocidad, recordar la posición y texto resaltado por párrafo.
- Audio con la pantalla bloqueada y controles en la notificación.
- Vinculación del celular con el PC mediante un código, sin cuentas.
- Tema claro y oscuro.
- Libros en español.

## Qué no entra

- Cuentas, login y varios usuarios.
- Resaltado palabra por palabra.
- PDF escaneados (requieren OCR), imágenes, tablas y pies de foto: se omiten.
- Filósofo que comenta o conversa sobre el texto.
- iOS, web y tienda de aplicaciones.
- Clonar la voz de una persona real sin su permiso.
- Servicios de pago o con cuota gratuita limitada.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| App | React Native con Expo, compilación propia, nunca Expo Go |
| Pruebas | Celular real por depuración inalámbrica |
| Servidor | Node con Fastify, en el PC del desarrollador |
| Limpieza | Reglas propias, sin IA ni LangChain |
| Voz | Qwen3-TTS 0,6B (Apache 2.0) en el PC, clonando una voz de referencia propia; sin ajuste de ritmo posterior |
| Audio | Se genera por adelantado y se guarda; tardar es aceptable |
| Seguridad de la conexión | Vinculación con código, el servidor solo atiende al celular vinculado |

## Riesgos abiertos

1. **Voz:** Qwen3-TTS en CPU (bf16) tarda unas 6 veces la duración del audio. Un capítulo de 30 minutos son unas 3 horas de PC. Por eso se narra por capítulos, por adelantado.
2. **Audio en segundo plano:** puede exigir una compilación propia con servicio en primer plano. Se confirma en la spec del reproductor.
3. **Conexión:** celular y PC deben estar en la misma red para vincular y para generar. La descarga queda guardada en el celular.
4. **Limpieza:** los libros con diseños complejos pueden salir imperfectos. Por eso las reglas de limpieza se amplían con cada libro probado.
5. **Tráfico sin cifrar:** celular y PC hablan por HTTP en la red local. El servidor rechaza con 403 toda petición que no venga de una dirección local, pero quien comparta tu Wi-Fi podría leer el tráfico. Se acepta para un proyecto personal; usa una red de confianza.

## Módulos y orden

1. `01-vinculacion`: código y conexión celular-PC.
2. `02-documentos`: subir el PDF y extraer el texto.
3. `03-limpieza`: encabezados, páginas y renglones.
4. `04-narracion`: voz, estilo y audio guardado.
5. `05-biblioteca`: libros, capítulos y avance.
6. `06-reproductor`: reproducción, posición y pantalla bloqueada.
7. `07-interfaz`: pantallas, temas y navegación.
8. `08-tecnologia`: stack, base de datos y API.

## Pantallas

Biblioteca (con menú lateral), añadir libro, perfil, reproductor y ajustes. No hay pantalla de revisión de texto: la limpieza es interna.
