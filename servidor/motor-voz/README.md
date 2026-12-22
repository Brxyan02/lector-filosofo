# Motor de voz

Se necesita `ffmpeg` en el PATH y un entorno Python con `qwen-tts`, `torch` y `soundfile`. En el PC de desarrollo se usa `MOTOR_PYTHON=/home/brxyan02/qwen-prueba/.venv/bin/python`. Sin esta variable el servidor busca `python3`. La primera carga de Qwen3-TTS-12Hz-0.6B-Base puede descargar el modelo.

En la carpeta externa `DATOS/voces/narrador-diario/` coloca `referencia.wav` y su transcripción exacta `referencia.txt` en UTF-8. Usa una voz propia o con permiso. Para añadir otra voz en español, inserta su `id`, `nombre` e `idioma` (`es`) en `voces` y usa una carpeta con ese identificador (letras ASCII, dígitos, guiones o guiones bajos). Los valores iniciales son temperatura 1, top_p 0,95 y top_k 50.

El servidor abre un proceso por trabajo. Recibe una línea JSON con `texto` y `salida` por petición y genera WAV mono PCM de 24 kHz sin cambiar el ritmo. La estimación en CPU es de cinco segundos de trabajo por segundo de audio. Las duraciones para el reproductor ya incluyen la pausa al final de cada párrafo salvo el último.
