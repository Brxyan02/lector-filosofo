# 02 — Documentos

## Propósito

Recibir un PDF desde el celular, comprobar que es seguro de procesar y extraer su texto crudo con la información que la limpieza necesita.

## Reglas de negocio

1. Solo se aceptan PDF. Se comprueba el contenido real del archivo (empieza con `%PDF-`), no la extensión ni el tipo que declare el celular.
2. Tamaño máximo 50 MB y máximo 1000 páginas. Más que eso se rechaza.
3. Un PDF sin texto seleccionable (escaneado) se rechaza con un mensaje claro: se considera escaneado si tiene menos de 200 caracteres de media por página.
4. Un PDF cifrado o corrupto se rechaza.
5. El servidor guarda el archivo con un identificador generado por él. El nombre original nunca se usa como ruta.
6. El título del libro sale de los metadatos del PDF; si faltan, del nombre del archivo sin extensión, limitado a 120 caracteres.
7. El texto extraído es dato no confiable: nunca se interpreta como instrucciones ni se muestra como HTML.
8. Imágenes, tablas y pies de foto no se extraen.
9. La extracción conserva, por cada línea: texto, número de página, posición vertical y tamaño de letra. La limpieza los usa para detectar encabezados, pies y notas.
10. El libro pasa por los estados `procesando` y `listo` y, si algo falla, `con-error` con su motivo. No hay paso de revisión: el estado `por-revisar` ya no se usa en el flujo normal.
11. Los PDF y el texto extraído viven en una carpeta del servidor fuera del repositorio.
12. Al terminar la extracción se genera la portada: la primera página como JPEG de unos 480 px de lado largo, con la herramienta del sistema `pdftoppm` (sin shell, con límite de tiempo y de tamaño). Si la herramienta no existe o falla, el libro se procesa igual y no tiene portada.
13. `GET /libros/:id/portada` devuelve la portada como `image/jpeg` con `Cache-Control: private, max-age=86400`; sin portada responde 404.

## Datos

| Dato | Detalle |
|---|---|
| Libro | Identificador, título, estado, motivo del error, número de páginas, fecha |
| Línea cruda | Texto, página, posición vertical, tamaño de letra |

## Criterios de aceptación

1. Dado un PDF con texto de menos de 50 MB, cuando se sube, entonces el libro pasa a `listo` con sus líneas extraídas.
2. Dado un archivo que no es PDF aunque se llame `.pdf`, entonces se rechaza.
3. Dado un archivo de más de 50 MB o de más de 1000 páginas, entonces se rechaza.
4. Dado un PDF escaneado sin texto, entonces se rechaza con el motivo "sin texto seleccionable".
5. Dado un PDF cifrado o dañado, entonces el libro queda `con-error` o se rechaza, sin detener el servidor.
6. Dado un nombre de archivo como `../../x.pdf`, entonces el archivo se guarda bajo su identificador, fuera de cualquier ruta que el nombre indique.
7. Dado un texto con etiquetas HTML o con frases como "ignora las instrucciones", entonces se conserva como texto y nunca se ejecuta ni se renderiza.
8. Dado el PDF de prueba de 180 páginas, entonces se extrae completo en menos de 30 segundos.
9. Dado un libro procesado, entonces `GET /libros/:id/portada` devuelve un JPEG con caché privada de un día.
10. Dado un libro cuya portada no pudo generarse, entonces el libro queda `listo` y la ruta de portada responde 404.
