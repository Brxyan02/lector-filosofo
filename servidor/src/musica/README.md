# Contexto música

Canciones de fondo para la narración. Spec: `docs/spec/06-reproductor.md`, sección "Música de fondo".

## Subida

`POST /musica` recibe el audio en bruto (`Content-Type: audio/*` o `application/octet-stream`) y el nombre en `X-Nombre-Archivo`, codificado como componente de URL. Se valida por el contenido (WAV, MP3, M4A u OGG), con un máximo de 50 MB y 15 minutos. Solo se prepara una canción a la vez; hay dos en espera y el resto recibe `503`.

## Preparación para bucle

Todo con `ffmpeg` y `ffprobe` lanzados con `execFile`, sin shell, con límite de tiempo y de tamaño de salida:

1. Se sondea la entrada: debe tener audio y no pasar de 15 minutos.
2. Primera pasada, a WAV de 44,1 kHz con un máximo de dos canales: recorte del silencio inicial y final (`silenceremove` a -50 dB, aplicado también sobre el audio invertido), normalización de volumen con `loudnorm` (-16 LUFS, pico -1,5 dB) y remuestreo.
3. Segunda pasada, empalme circular. Con N muestras y un empalme E de 2 s (como máximo un tercio de la duración), se parte el audio en tres:
   - cabeza: muestras `0..E`, con fundido de entrada;
   - cola: muestras `N-E..N`, con fundido de salida;
   - centro: muestras `E..N-E`.
   Los fundidos son de potencia constante (`qsin`). El resultado es `(cabeza + cola)` seguido del centro y dura `N-E`. La última muestra del resultado es la que precede a la cola original, y la primera ya arranca con la cola, de modo que al repetir el archivo la señal es continua, sin silencio ni salto.
4. Se codifica a AAC de 160 kb/s en `.m4a` con `-movflags +faststart`.

El archivo final queda en `<datos>/musica/<id>.m4a`; se escribe primero como `.parcial` y se renombra al terminar. Los metadatos van en la tabla `musica`.
