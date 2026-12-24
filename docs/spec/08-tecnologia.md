# 08 — Tecnología

## Propósito

Fijar el stack, la base de datos, el formato de audio y la API entre celular y servidor, para que las specs de los módulos se implementen sin ambigüedad.

## Stack

| Parte | Elección | Motivo |
|---|---|---|
| Lenguaje | TypeScript estricto en todo, salvo el motor de voz | Un solo lenguaje y tipos compartidos |
| Gestor | pnpm con workspaces: `app/`, `servidor/`, `contratos/` | Un repositorio, tres paquetes |
| Servidor | Node 24 con Fastify, ejecutando TypeScript directamente | Sin paso de compilación |
| Validación | Zod, en `contratos/`, para toda entrada externa | Los mismos esquemas en celular y servidor |
| Extracción de PDF | `pdfjs-dist` | Da texto, posición y tamaño de letra por línea |
| Motor de voz | Qwen3-TTS 0,6B en Python, proceso local aparte | Decidido tras las pruebas |
| Audio | `ffmpeg` del PC para unir y comprimir a AAC en `.m4a` | Formato que Android reproduce sin más |
| App | React Native con Expo, compilación de desarrollo, nunca Expo Go | Decidido en `00-alcance` |
| Navegación | Expo Router | Rutas por archivos |
| Pruebas | Vitest; el celular real con el MCP del móvil | Decidido en `00-alcance` |

La versión exacta de cada librería de Expo se confirma contra la documentación de su SDK al instalarla.

## Base de datos

### Servidor: SQLite
- Un archivo local en la carpeta de datos (`DATOS`), fuera del repositorio.
- Se usa el módulo SQLite que trae Node 24, sin dependencia nativa que compilar.
- Guarda dispositivos vinculados, libros, capítulos, párrafos, voces, ajustes de lectura, bloques con sus párrafos, el punto de escucha y las canciones de fondo.
- Las migraciones son archivos SQL numerados que se aplican en orden al arrancar. Cada una corre en una transacción.
- Toda consulta es parametrizada.
- Los PDF, los audios y las muestras de voz son archivos en disco, referenciados desde la base. Nunca van dentro de ella.

### Celular: SQLite local
- Guarda libros, capítulos, descargas por bloque, avance, estado de cada libro, perfil, preferencias y canciones, según `05-biblioteca` y `06-reproductor`.
- Los audios descargados son archivos del almacenamiento privado de la app.
- La credencial de vinculación va en el almacenamiento seguro del sistema, no en la base.

## Carpeta de datos del servidor

```
<DATOS>/
  base.sqlite
  libros/<id>/original.pdf
  libros/<id>/bloques/<id>.m4a
  voces/<id>/referencia.wav
  musica/<id>.m4a
```

Ruta configurable con la variable `DATOS`. Todo lo de esta carpeta está ignorado por git.

## Arquitectura del servidor

Un contexto por módulo, cada uno con `dominio/`, `aplicacion/` e `infraestructura/`, según el `AGENTS.md`:

| Contexto | Spec |
|---|---|
| `vinculacion` | 01 |
| `documentos` | 02 |
| `limpieza` | 03 |
| `narracion` | 04 |
| `musica` | 06 |

La biblioteca, el reproductor y la interfaz son de la app. Un contexto solo usa a otro a través de su `index.ts`.

## Motor de voz

- El servidor lanza un programa Python local, que mantiene cargado el modelo, y le habla por la entrada y salida estándar con líneas JSON. Nunca se pasa texto en la línea de comandos.
- El programa recibe párrafos y devuelve la ruta del audio de cada uno.
- Un fallo del motor nunca tumba el servidor.

## API entre celular y servidor

Todas, salvo la vinculación y la salud, exigen la credencial. Cuerpos y respuestas en JSON validado con Zod.

La subida (`POST /libros`) recibe el PDF en bruto con `Content-Type: application/pdf` y el nombre codificado como componente de URL en `X-Nombre-Archivo` (hasta 200 caracteres codificados). Responde `202` con un libro en estado `procesando`; el teléfono consulta el estado con `GET /libros/:id`. Solo esta ruta admite cuerpos de hasta 50 MB; las demás conservan el límite de 1 MB. Si la cola o las subidas simultáneas están al límite, responde `503` y se puede reintentar.

| Ruta | Para qué | Spec |
|---|---|---|
| `GET /salud` | Comprobar que el servidor está activo | base |
| `POST /vinculacion` | Cambiar un código por una credencial | 01 |
| `POST /libros` | Subir un PDF (cuerpo en bruto `application/pdf`, cabecera `X-Nombre-Archivo`) | 02 |
| `GET /libros` y `GET /libros/:id` | Ver libros y su estado | 02 |
| `GET /libros/:id/portada` | Portada del libro; 404 si no hay | 05 |
| `GET /libros/:id/capitulos` | Partes con su texto limpio y sus párrafos | 03 |
| `DELETE /libros/:id` | Borrar un libro | 05 |
| `GET /ajustes` y `PUT /ajustes` | Ajustes globales de lectura y adelanto | 04 |
| `GET /voces` | Lista de voces | 04 |
| `GET /libros/:id/lectura` | Plan de lectura: partes legibles y sus bloques | 04 |
| `POST /libros/:id/escucha` | Informar el punto de escucha y activar el planificador | 04 |
| `GET /bloques/:id/audio` | Descargar el audio de un bloque, con soporte de rangos | 04 |
| `POST /musica` | Subir una canción de fondo (cuerpo en bruto de audio, cabecera `X-Nombre-Archivo`); responde `201` con la canción | 06 |
| `GET /musica` | Lista de canciones, por orden de creación | 06 |
| `GET /musica/:id/audio` | Descargar la canción preparada (`audio/mp4`), con soporte de rangos | 06 |
| `DELETE /musica/:id` | Borrar una canción y su archivo | 06 |

## Reglas

1. El servidor responde 403 a toda petición que no venga de una dirección local (privada, de enlace local o de bucle), y el puerto es configurable.
2. Cada petición valida su entrada en el borde; lo que no cumple el esquema se rechaza con 400.
3. Los errores responden con un código y un mensaje corto, sin trazas ni rutas internas.
4. Las claves y credenciales nunca viajan en la URL ni se guardan en logs.
5. Ninguna clave de servicio externo existe en el proyecto: no hay servicios de pago.
6. Toda librería nueva pasa por la auditoría de dependencias antes de entrar.

## Criterios de aceptación

1. Dado un servidor recién instalado, cuando arranca, entonces crea su base y aplica las migraciones sin intervención.
2. Dada una migración fallida, entonces la base queda como estaba antes.
3. Dada una ruta con credencial inválida, entonces responde 401 sin datos.
4. Dado un cuerpo que incumple el esquema, entonces responde 400.
5. Dado un error interno, entonces la respuesta no contiene rutas del disco ni trazas.
6. Dado el motor de voz caído, entonces el servidor sigue respondiendo y el bloque queda `fallido`.
7. Dado el repositorio, entonces no contiene PDF, audios, muestras de voz ni la base de datos.
