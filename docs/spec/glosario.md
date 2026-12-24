# Glosario

Los nombres del código siguen estos términos.

| Término | Significado |
|---|---|
| Libro | Un PDF añadido a la biblioteca, con título, capítulos y avance |
| Biblioteca | Conjunto de libros del celular |
| Capítulo | Parte de un libro que se limpia, revisa y narra por separado |
| Párrafo | Unidad mínima de texto narrado y resaltado |
| Texto crudo | Texto extraído del PDF sin tratar |
| Texto limpio | Texto sin encabezados, pies ni números de página, con renglones unidos |
| Limpieza | Proceso que convierte texto crudo en texto limpio |
| Revisión | Pantalla donde se veía el texto limpio antes de narrar. Retirada: la limpieza es interna |
| Voz | Configuración del narrador: identificador, idioma y estilo |
| Narración | Audio generado a partir del texto limpio de un capítulo con una voz |
| Trabajo de narración | Tarea del servidor que genera la narración; tiene estado y avance |
| Descarga | Copia de una narración guardada en el celular |
| Avance | Posición de escucha en un libro: capítulo, párrafo y segundo |
| Reproductor | Parte de la app que reproduce una narración descargada |
| Servidor | Programa en el PC que extrae, limpia y narra |
| Vinculación | Acuerdo entre un celular y el servidor mediante un código |
| Código de vinculación | Número de un solo uso y con caducidad que muestra el servidor |
| Dispositivo vinculado | Celular autorizado por el servidor |
| Canción de fondo | Audio que suena en bucle bajo la narración; el servidor lo prepara al subirlo |
| Ajustes | Pantalla de voz, tema y conexión con el servidor |

## Estados

- **Libro:** `procesando`, `listo`, `con-error`. (`por-revisar` se conserva en los contratos por compatibilidad, pero ya no se usa.)
- **Trabajo de narración:** `en-cola`, `en-curso`, `terminado`, `fallido`, `cancelado`.
- **Descarga:** `pendiente`, `descargando`, `guardada`, `fallida`.
