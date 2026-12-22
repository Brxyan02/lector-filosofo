# 05 — Biblioteca

## Propósito

Guardar en el celular los libros con sus portadas, favoritos, avance y audios descargados, y recordar qué se está escuchando.

## Reglas de negocio

1. La biblioteca vive en el celular. El servidor es la fuente de los libros y los audios; el celular guarda una copia de lo que se descarga.
2. Cada libro tiene portada. El servidor la genera a partir de la primera página del PDF con una herramienta del sistema si está disponible; si no, la app dibuja una portada con el título.
3. Cada libro puede marcarse como favorito. Los favoritos y el avance son locales al celular.
4. Un libro está "en escucha" si tiene avance guardado y no está terminado. Se muestran ordenados por última escucha.
5. El avance de un libro es: parte, párrafo y segundo. Se guarda al pausar, al cambiar de parte, al saltar y cada 10 segundos al reproducir. Al abrir un libro se reanuda desde su avance.
6. Un libro se considera terminado al acabar su último bloque legible.
7. Descarga por bloque: un bloque `listo` puede descargarse. Su descarga pasa por `pendiente`, `descargando`, `guardada` o `fallida`. Se descarga a un archivo temporal y solo al verificar el tamaño esperado se marca `guardada`; una descarga interrumpida nunca queda marcada como guardada y se reintenta desde cero.
8. Los bloques en la ventana de escucha se descargan automáticamente en cuanto están `listos`, con la app abierta. Una descarga `guardada` se reproduce sin conexión con el PC.
9. El usuario puede borrar las descargas de un libro para liberar espacio, sin perder el libro ni el avance. También puede borrar un libro entero, con confirmación. Borrarlo en el celular lo borra también del servidor.
10. La app muestra cuánto espacio ocupan las descargas.
11. Perfil local, sin cuenta: nombre, foto (elegida del teléfono y copiada al almacenamiento de la app) y estadísticas: tiempo total escuchado, libros terminados y libros en escucha.
12. Las consultas a la base local son parametrizadas.
13. Si un libro ya no existe en el servidor, se elimina de la biblioteca local al sincronizar.

## Datos

| Dato | Detalle |
|---|---|
| Libro | Identificador, título, estado, favorito, portada, última escucha |
| Parte | Libro, orden, título, tipo |
| Bloque | Parte, orden, estado, duraciones, descarga local |
| Avance | Libro, parte, párrafo, segundo, fecha |
| Perfil | Nombre, foto |
| Estadísticas | Segundos escuchados, libros terminados |

## Criterios de aceptación

1. Dado un libro marcado como favorito, entonces aparece en Favoritos y la marca se conserva al cerrar la app.
2. Dado un libro con avance y sin terminar, entonces aparece en "Escuchando ahora" ordenado por última escucha.
3. Dado un avance en la parte 2, párrafo 14, segundo 31, cuando se cierra y se abre la app, entonces se reanuda ahí.
4. Dado el avance guardado cada 10 segundos, cuando la app se cierra de golpe, entonces se pierden como máximo 10 segundos.
5. Dado un bloque descargado, entonces se reproduce con el PC apagado.
6. Dada una descarga interrumpida a mitad, entonces no queda marcada como `guardada`.
7. Dado un archivo con tamaño distinto al informado, entonces la descarga queda `fallida`.
8. Dado un libro borrado, entonces el celular y el servidor lo eliminan, tras confirmar.
9. Dado un libro borrado en el servidor, cuando la app sincroniza, entonces desaparece de la biblioteca local.
10. Dado el perfil con nombre y foto, entonces se muestran en el menú lateral y se conservan al reabrir.
11. Dado un título con comillas o caracteres de SQL, entonces se guarda y se muestra intacto.
12. Dado un PDF sin herramienta de portada disponible, entonces la app muestra una portada dibujada con el título.
