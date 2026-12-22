# 04 — Narración

## Propósito

Generar por adelantado, en el PC, el audio de los capítulos que el usuario elige, con una voz de narrador, y guardarlo para que el celular lo descargue.

## Reglas de negocio

1. Solo se narran capítulos incluidos del texto limpio. Los omitidos no.
2. Un trabajo de narración corresponde a un capítulo y una voz. Pasa por `en-cola`, `en-curso`, `terminado`, `fallido` o `cancelado`.
3. El servidor ejecuta un solo trabajo a la vez, en orden de llegada.
4. El usuario puede cancelar un trabajo en cola o en curso. Cancelar no borra el audio de otros capítulos.
5. El motor de voz es Qwen3-TTS 0,6B, ejecutado como un proceso local aparte. La app nunca habla con él directamente.
6. La voz se define por: identificador, nombre, idioma, audio de referencia, texto del audio de referencia y parámetros de muestreo. Hay una voz al inicio, y el sistema admite varias.
7. El audio de referencia y los audios generados nunca entran al repositorio. Se guardan en una carpeta del servidor fuera de él.
8. El texto se narra párrafo por párrafo. De cada párrafo se guarda su audio y su duración, para resaltar y saltar por párrafos.
9. Los párrafos se unen en un solo archivo por capítulo, con una pausa de 0,8 s entre párrafos. El resultado se guarda en un formato comprimido compatible con Android.
10. El avance del trabajo se informa como párrafos hechos sobre párrafos totales.
11. Si un párrafo falla, se reintenta una vez. Si vuelve a fallar, el trabajo queda `fallido` con el motivo, y los párrafos ya hechos se conservan para reanudar.
12. Si el servidor se reinicia, un trabajo en curso vuelve a la cola y reanuda desde el último párrafo hecho.
13. El motor de voz se invoca con argumentos controlados por el servidor. El texto del libro viaja como dato, nunca como parte de un comando.
14. Un párrafo de más de 600 caracteres se divide en frases antes de generar el audio.
15. El tiempo estimado se calcula con el ritmo medido en el PC, unas 5 veces la duración del audio.

## Datos

| Dato | Detalle |
|---|---|
| Voz | Identificador, nombre, idioma, referencia, parámetros |
| Trabajo de narración | Identificador, capítulo, voz, estado, párrafos hechos y totales, motivo del fallo, fechas |
| Narración | Capítulo, voz, archivo, duración total, duración de cada párrafo |

## Criterios de aceptación

1. Dado un capítulo incluido, cuando el usuario pide narrarlo, entonces se crea un trabajo `en-cola` que pasa a `en-curso` y termina en `terminado` con un archivo y la duración de cada párrafo.
2. Dado un capítulo omitido, cuando se pide narrarlo, entonces se rechaza.
3. Dados dos trabajos, entonces nunca corren a la vez.
4. Dado un trabajo en curso, cuando se cancela, entonces pasa a `cancelado` y el proceso de voz se detiene.
5. Dado un fallo en un párrafo, entonces se reintenta una vez; si persiste, el trabajo queda `fallido` con motivo.
6. Dado un reinicio del servidor a mitad de un trabajo, entonces el trabajo se reanuda sin repetir los párrafos ya hechos.
7. Dado un párrafo con comillas, saltos de línea o caracteres de shell, entonces se narra como texto y no ejecuta nada.
8. Dado un trabajo en curso, entonces el avance refleja los párrafos hechos.
9. Dada una voz nueva en la lista, entonces se puede usar sin cambiar el código del servidor.
10. Dada la suma de las duraciones de los párrafos y las pausas, entonces coincide con la duración del archivo con una diferencia menor a 0,2 s.
