# 05 — Biblioteca

## Propósito

Guardar en el celular los libros, sus capítulos y las narraciones descargadas, y recordar el avance en cada libro.

## Reglas de negocio

1. La biblioteca vive en el celular. El servidor es la fuente de los libros y las narraciones; el celular guarda una copia de lo que se descarga.
2. Cada libro muestra: título, número de capítulos narrados sobre incluidos y avance.
3. Un capítulo puede estar: sin narrar, en cola, narrando, narrado, descargando o descargado.
4. El usuario puede descargar una narración terminada. Su descarga pasa por `pendiente`, `descargando`, `guardada` o `fallida`.
5. Si una descarga se interrumpe, se reintenta desde cero y nunca deja un archivo a medias como si estuviera guardada.
6. Se verifica que el archivo descargado coincida con el tamaño que informó el servidor antes de marcarlo `guardada`.
7. Una narración `guardada` se reproduce sin conexión al PC.
8. El avance de un libro es: capítulo, párrafo y segundo. Se guarda al pausar, al cambiar de capítulo y cada 10 segundos al reproducir.
9. Al abrir un libro se reanuda desde su avance. Un libro nuevo empieza en el primer capítulo narrado.
10. El usuario puede borrar la descarga de un capítulo para liberar espacio, sin perder el libro ni el avance. También puede borrar un libro entero, y se le avisa de que se pierde su avance.
11. Borrar un libro en el celular también borra su texto y su audio del servidor, tras una confirmación.
12. La app muestra cuánto espacio ocupan las descargas.
13. Los datos de la biblioteca (libros, capítulos, avance) se guardan en una base de datos local. Las consultas son siempre parametrizadas.

## Datos

| Dato | Detalle |
|---|---|
| Libro | Identificador, título, estado, fecha |
| Capítulo | Libro, orden, título, estado de narración y de descarga |
| Descarga | Capítulo, archivo local, tamaño, estado |
| Avance | Libro, capítulo, párrafo, segundo, fecha |

## Criterios de aceptación

1. Dado un libro con 3 capítulos narrados y 1 incluido sin narrar, entonces la tarjeta muestra 3 de 4.
2. Dada una narración terminada, cuando se descarga, entonces queda `guardada` y se reproduce con el PC apagado.
3. Dada una descarga interrumpida a mitad, entonces no queda marcada como `guardada`.
4. Dado un archivo con tamaño distinto al informado, entonces la descarga queda `fallida`.
5. Dado un avance en el capítulo 2, párrafo 14, segundo 31, cuando se cierra la app y se abre, entonces se reanuda ahí.
6. Dado el avance guardado cada 10 segundos, cuando la app se cierra de golpe, entonces se pierden como máximo 10 segundos.
7. Dada la descarga de un capítulo borrada, entonces el libro y su avance se conservan.
8. Dado un libro borrado, entonces el celular y el servidor lo eliminan, tras confirmar.
9. Dado un título con comillas o caracteres de SQL, entonces se guarda y se muestra intacto.
