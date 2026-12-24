# 06 — Reproductor

## Propósito

Reproducir el audio de un libro, parte tras parte, con una barra tipo YouTube que muestra los cortes entre partes y lo que ya está listo, resaltar el párrafo que suena y seguir funcionando con la pantalla bloqueada.

## Reglas de negocio

1. El reproductor sigue el plan de lectura del libro: las partes legibles en orden, cada una con sus bloques.
2. Controles: reproducir y pausar, retroceder 15 s, avanzar 30 s, párrafo anterior y siguiente, y parte anterior y siguiente.
3. Velocidad: 0,75×, 1×, 1,25×, 1,5× y 2×. Se conserva entre sesiones y no cambia el tono.
4. **Barra de progreso:** representa todo el libro legible. Muestra un corte visible entre una parte y la siguiente. Cada tramo se dibuja según su estado: reproducido, listo, en generación o aún sin generar. La duración de los bloques sin generar es una estimación y se marca como tal. Tocar o arrastrar la barra salta a ese punto.
5. Saltar a un punto cuyo bloque no está `listo` pone el reproductor en "generando": muestra el tiempo estimado, avisa al servidor del nuevo punto de escucha y empieza a reproducir en cuanto el bloque está disponible y descargado.
6. Al terminar un bloque, sigue con el siguiente. Si el siguiente no está listo, espera en "generando" y reanuda solo cuando lo esté.
7. El texto se muestra por párrafos y se resalta el párrafo que suena, con desplazamiento automático. Si el usuario desplaza la lista a mano, esta vuelve sola al párrafo activo tras 6 segundos sin tocarla. Tocar un párrafo salta a su inicio. El párrafo activo sale de las duraciones por párrafo del bloque.
8. El audio sigue con la pantalla bloqueada y con la app en segundo plano. La notificación muestra libro, parte y controles.
9. Una llamada u otra app que pida el audio lo pausa, y no se reanuda sola. Desconectar los auriculares lo pausa.
10. El texto se muestra siempre como texto plano, nunca HTML.
11. Contador de apagado opcional: 15, 30 o 60 minutos.
12. El avance se guarda como indica `05-biblioteca`. El estado de escucha se informa al servidor como indica `04-narracion`.

## Criterios de aceptación

1. Dado un libro con tres partes legibles, entonces la barra muestra dos cortes visibles.
2. Dado un bloque sin generar, entonces su tramo se ve distinto y su duración aparece como estimada.
3. Dado un salto a un bloque sin generar, entonces el reproductor muestra "generando", avisa al servidor y reproduce cuando el bloque está listo.
4. Dado el fin de un bloque con el siguiente listo, entonces continúa sin pausa audible.
5. Dado el fin de un bloque con el siguiente sin generar, entonces espera y luego reanuda solo.
6. Dado el audio en marcha, entonces el párrafo resaltado cambia cuando cambia el párrafo hablado.
7. Dada la pantalla bloqueada, entonces el audio continúa durante al menos 10 minutos y la notificación permite pausar.
8. Dada una llamada entrante, entonces se pausa y no se reanuda sola.
9. Dado el cambio de velocidad a 1,5×, entonces la duración baja y el tono no cambia.
10. Dado un texto con etiquetas HTML en un párrafo, entonces se ve como texto.

## Música de fondo

1. El usuario puede elegir una canción de fondo para cada libro, desde un icono de música en el reproductor. La ventana ofrece "Sin música", la lista de canciones del servidor y "Subir canción". La elección se guarda en el celular, por libro.
2. La canción suena en bucle en un segundo reproductor del celular, a la vez que la narración. Empieza y se detiene con ella, con un fundido corto al reanudar y al pausar.
3. Dos volúmenes globales en Ajustes, de 0 a 100 %: volumen de lectura (por defecto 60 %) y volumen de fondo (por defecto 20 %). Ambos son relativos al volumen del sistema: al bajar el volumen del teléfono bajan los dos.
4. El servidor prepara cada canción al subirla, para que el bucle no se note: recorta el silencio de los extremos, iguala el volumen, mezcla el final con el inicio y la guarda como AAC. Solo acepta audio (WAV, MP3, M4A u OGG verificados por su contenido) de hasta 50 MB y 15 minutos.
5. Las canciones viven en la carpeta de datos del servidor, fuera del repositorio. Nunca se publican.
6. API: `POST /musica` (cuerpo en bruto del audio, cabecera `X-Nombre-Archivo`) responde 201 con la canción; `GET /musica` lista; `GET /musica/:id/audio` descarga con rangos (`audio/mp4`); `DELETE /musica/:id` borra.
7. El celular descarga la canción elegida y la reproduce sin conexión.

### Criterios de aceptación de la música
1. Dada una canción elegida, cuando suena la narración, entonces la música suena en bucle a su volumen.
2. Dada la narración pausada, entonces la música se detiene con fundido.
3. Dados lectura 60 % y fondo 20 %, cuando se baja el volumen del sistema, entonces ambos bajan en proporción.
4. Dado un archivo que no es audio o mayor de 50 MB, entonces el servidor lo rechaza con un mensaje claro.
5. Dada una canción preparada, entonces el empalme del final con el inicio no tiene silencio ni salto.
6. Dado "Sin música", entonces el libro se escucha solo con la voz.
