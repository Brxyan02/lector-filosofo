# Motor de voz

Se necesita `ffmpeg` en el PATH y un entorno Python con `qwen-tts`, `torch` y `soundfile`. En el PC de desarrollo se usa `MOTOR_PYTHON=/home/brxyan02/qwen-prueba/.venv/bin/python`. Sin esta variable el servidor busca `python3`. La primera carga de Qwen3-TTS-12Hz-0.6B-Base puede descargar el modelo.

En la carpeta externa `DATOS/voces/narrador-diario/` coloca `referencia.wav` y su transcripción exacta `referencia.txt` en UTF-8. Usa una voz propia o con permiso. Para añadir otra voz en español, inserta su `id`, `nombre` e `idioma` (`es`) en `voces` y usa una carpeta con ese identificador (letras ASCII, dígitos, guiones o guiones bajos). Los valores iniciales son temperatura 1, top_p 0,95 y top_k 50.

El servidor abre un proceso por trabajo. Recibe una línea JSON con `texto` y `salida` por petición y genera WAV mono PCM de 24 kHz sin cambiar el ritmo. La estimación en CPU es de seis segundos de trabajo por segundo de audio con la configuración por defecto. Las duraciones para el reproductor ya incluyen la pausa al final de cada párrafo salvo el último.

## Memoria y preparación de la voz

El modelo en float32 necesita unos 5,5 GB de RAM libres (pico medido de 6,2 GB), así que solo debe haber un motor cargado a la vez. La carpeta de la voz vive fuera del repositorio (`DATOS/voces/<id>/`) y nunca se versiona. Al arrancar, el motor calcula una sola vez la preparación de la voz a partir de `referencia.wav` y `referencia.txt` y la reutiliza en cada párrafo.

## Variables de entorno

| Variable | Efecto | Estado |
| --- | --- | --- |
| `MOTOR_BF16=1` | Carga el modelo en bfloat16: unos 3,6 GB de RAM y más rápido, pero el tono y la entonación cambian | Opcional, arriesgado |
| `MOTOR_HILOS=n` | Fija los hilos de PyTorch. El valor por defecto (4, los núcleos físicos) es el mejor; 8 es mucho más lento | Opcional |

## Mediciones

Tres párrafos sintéticos de 300 a 500 caracteres, misma semilla, Intel i5-1135G7 de 4 núcleos físicos sin GPU, con el PC en uso. Los segundos de trabajo por segundo de audio son tiempo real de pared. Los valores varían unos puntos con la carga del PC.

| Configuración | s de trabajo por s de audio | RAM máxima | Resultado |
| --- | --- | --- | --- |
| Línea base (preparar la voz en cada párrafo) | 6,8 | 6,2 GB | Referencia |
| Preparación reutilizada, `inference_mode` | 6,7 | 6,1 GB | Audio idéntico byte a byte |
| 8 hilos en lugar de 4 | 9,0 | 6,4 GB | Peor |
| Lote de varios párrafos en float32 | no cabe | más de 6,5 GB | El proceso se queda sin memoria |
| Lote de 2 párrafos en bfloat16 | 4,6 (igual que sin lote) | 4,3 GB | Sin mejora de rendimiento |
| bfloat16 (`MOTOR_BF16=1`) | 4,6 a 4,9 | 3,6 GB | Tono mediano 81 Hz frente a 86 Hz, contorno distinto |
| Referencia de 16 s en lugar de 41 s | 4,9 frente a 6,0 | 5,8 GB | Tono 83 Hz frente a 86 Hz, contorno distinto |
| bfloat16 y referencia de 16 s | 3,6 | 3,5 GB | Tono 78 Hz frente a 90 Hz |
| Cuantización int8 dinámica de Linear | no funciona | | El proceso se queda sin memoria |

Los cambios con sampling distinto producen contornos de tono distintos (correlación 0,15 a 0,35 frente a la línea base), así que solo son seguros los que dan audio idéntico. Para probar una referencia más corta, copia la carpeta de la voz fuera del repositorio, recorta `referencia.wav` en una pausa entre frases, ajusta `referencia.txt` a las frases que quedan y compara el timbre a oído antes de adoptarla.
