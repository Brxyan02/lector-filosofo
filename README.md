# Lector Filósofo

Aplicación Android que lee PDFs en voz alta con una voz de narrador expresiva y música de fondo. Un servidor en el PC genera el audio por adelantado; el teléfono lo descarga y lo reproduce sin conexión, con la pantalla bloqueada, recordando la posición en cada libro.

## Demostración

[![Vista previa de la demostración](docs/capturas/demo.gif)](https://github.com/Brxyan02/lector-filosofo/releases/download/v0.1.0/demo.mp4)

Toca la vista previa para abrir el **vídeo completo con sonido** (1 min 35 s).

## Descargar y probar

1. **Vídeo con sonido:** [demo.mp4](https://github.com/Brxyan02/lector-filosofo/releases/download/v0.1.0/demo.mp4)
2. **App para Android (APK):** [lector-filosofo.apk](https://github.com/Brxyan02/lector-filosofo/releases/download/v0.1.0/lector-filosofo.apk) (36 MB, Android 64 bits). Al instalarla, Android pedirá permitir "fuentes desconocidas".
3. Todas las versiones: [página de Releases](https://github.com/Brxyan02/lector-filosofo/releases).

La app sola no genera el audio: necesita el servidor de este repositorio ejecutándose en un PC (ver "Requisitos para narrar"). Por eso el vídeo es la forma más rápida de ver cómo funciona.

| Biblioteca | Reproductor | Ajustes |
| --- | --- | --- |
| ![Biblioteca](docs/capturas/biblioteca.png) | ![Reproductor](docs/capturas/reproductor.png) | ![Ajustes](docs/capturas/ajustes.png) |

## Qué hace

- Importa un PDF, separa capítulos y limpia el texto (marcas de nota, encabezados, prólogos) con reglas propias, sin IA.
- Narra por bloques con Qwen3-TTS en el PC, empezando por donde estás leyendo.
- Descarga el audio al teléfono para escuchar sin servidor.
- Música de fondo en bucle por libro, con volúmenes de lectura y fondo independientes.
- Resalta el párrafo que suena y permite saltar tocando cualquier párrafo.
- Velocidad, temporizador de apagado y biblioteca con progreso.

## Arquitectura

Proyecto hecho con especificación primero y diseño guiado por el dominio.

- `app/`: React Native con Expo (build de desarrollo), TypeScript estricto, SQLite local.
- `servidor/`: Node 24 y Fastify. Un contexto delimitado por carpeta (`dominio/`, `aplicacion/`, `infraestructura/`): documentos, limpieza, narración, música, vinculación.
- `contratos/`: tipos compartidos entre app y servidor.
- `docs/spec/`: especificación del negocio y glosario, previa al código.

Las pruebas se escriben antes que la implementación (Vitest). `pnpm check` ejecuta tipos, lint, pruebas y escaneo de secretos.

## Requisitos para narrar

- PC con unos 5,5 GB de RAM libres para el motor de voz (cierra navegadores y Docker mientras se genera).
- Teléfono y PC en la misma red, o conectados por `adb reverse`.
- Node 24 y pnpm.

## Ejecutar

```
pnpm install
pnpm check
```

El servidor se configura con variables de entorno (`DATOS`, `PUERTO`, `MOTOR_PYTHON`, `MOTOR_BF16`, `BLOQUE_CARACTERES`); el teléfono se vincula al servidor con un código de emparejamiento.

## Estado

Proyecto de portafolio. El motor de voz corre localmente; no hay servicio en la nube.
