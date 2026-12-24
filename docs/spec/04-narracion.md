# 04 — Narración

## Propósito

Generar en el PC, por adelantado y por bloques, el audio de las partes del libro que el usuario quiere escuchar, con una voz de narrador. Un planificador decide qué bloque generar según dónde escucha el usuario.

## Conceptos

- **Parte:** un capítulo del texto limpio, con un tipo: `contenido`, `prefacio`, `prologo`, `introduccion`, `nota`, `agradecimientos` u `otro`.
- **Parte legible:** una parte de tipo `contenido` (siempre) o de otro tipo cuyo interruptor global esté activo.
- **Bloque:** unidad de generación, de unos 10 minutos de audio (hasta 9000 caracteres por defecto, configurable con `BLOQUE_CARACTERES`), formada por párrafos consecutivos de una sola parte. Un párrafo nunca se parte entre bloques.
- **Adelanto:** número de bloques que se generan por delante del punto de escucha.

## Reglas de negocio

### Ajustes globales de lectura
1. El servidor guarda unos ajustes globales: leer prefacio, prólogo, introducción, notas, agradecimientos y otros (todos desactivados por defecto) y el adelanto (0 a 10, por defecto 2); el adelanto solo se cambia desde el servidor, la app no lo muestra. El contenido principal siempre se lee.
2. Cambiar un ajuste actualiza qué partes son legibles al instante y reevalúa la planificación. No borra audio ya generado.

### Bloques y plan de lectura
3. Al terminar de limpiarse un libro, el servidor divide sus partes en bloques. Cada bloque guarda su estado: `pendiente`, `en-cola`, `generando`, `listo` o `fallido`.
4. El plan de lectura de un libro lista sus partes legibles, en orden, con sus bloques. Cada bloque informa su duración estimada (caracteres / 15 por segundo) y, si está `listo`, su duración real y la de cada párrafo.
5. El plan informa la duración total estimada y la parte ya lista.

### Planificador
6. El celular avisa del punto de escucha (parte y párrafo) cuando se abre un libro, al cambiar de parte, al saltar y cada 30 segundos al reproducir.
7. El planificador garantiza, en este orden de prioridad: el bloque que contiene el punto de escucha, y después los siguientes bloques legibles hasta el adelanto configurado.
8. Si el punto de escucha salta a otro sitio, los bloques fuera de la nueva ventana pasan de `en-cola` a `pendiente`. Un bloque ya `generando` termina. Los bloques `listo` nunca se borran por esto.
9. Cuando el usuario avanza y entra un bloque nuevo en la ventana, se encola solo.
10. Un solo bloque se genera a la vez. Dentro del bloque, el audio se genera párrafo por párrafo, y cada párrafo hecho se conserva para poder reanudar tras un fallo o un reinicio.
11. Un fallo en un párrafo se reintenta una vez; si persiste, el bloque queda `fallido` con motivo corto, y se reintenta al volver a entrar en la ventana.
12. Si el servidor se reinicia, los bloques `generando` vuelven a `en-cola` y reanudan desde el último párrafo hecho.

### Audio
13. El audio de un bloque es un archivo `.m4a` (AAC) con los párrafos unidos con una pausa de 0,8 s entre ellos (sin pausa tras el último). Las duraciones por párrafo incluyen su pausa, salvo la del último.
14. El audio se descarga con soporte de rangos (reanudar).

### Motor de voz
15. El motor es Qwen3-TTS 0,6B en un proceso Python local aparte, con comunicación por líneas JSON. El texto del libro viaja como dato, nunca en una línea de comandos.
16. La voz se define por: identificador, nombre, idioma, audio de referencia, texto de referencia y parámetros de muestreo. La voz y su referencia viven fuera del repositorio. Una voz nueva en la tabla funciona sin cambiar código.
17. El motor necesita unos 5,5 GB de RAM libres (unos 3,6 GB con `MOTOR_BF16=1`, la opción recomendada). Si el sistema lo mata por falta de memoria, el bloque queda `fallido` con el motivo "Memoria insuficiente".
18. Un fallo del motor nunca tumba el servidor.

## Datos

| Dato | Detalle |
|---|---|
| Ajustes de lectura | Seis interruptores y el adelanto |
| Voz | Identificador, nombre, idioma, referencia, parámetros |
| Bloque | Capítulo, orden, párrafo inicial y final, caracteres, estado, motivo del fallo, archivo, duraciones |
| Escucha | Libro, capítulo, párrafo, voz, fecha |

## Criterios de aceptación

1. Dados los ajustes por defecto, cuando se pide el plan, entonces solo aparecen las partes de tipo `contenido`.
2. Dado el interruptor de prólogo activado, entonces el plan incluye también las partes de tipo `prologo`, sin borrar nada.
3. Dado un punto de escucha en el bloque 1 y adelanto 2, entonces el planificador deja en cola los bloques 1, 2 y 3 en ese orden y ningún otro.
4. Dado un salto al bloque 8, entonces los bloques 2 y 3 en cola pasan a `pendiente`, y el 8 se genera primero.
5. Dado un bloque `listo`, cuando el punto de escucha se aleja, entonces su audio se conserva.
6. Dados dos bloques en cola, entonces nunca se generan a la vez.
7. Dado un fallo en un párrafo, entonces se reintenta una vez; si persiste, el bloque queda `fallido` con motivo.
8. Dado un reinicio a mitad de un bloque, entonces se reanuda sin repetir los párrafos ya hechos.
9. Dado un bloque `listo`, entonces la suma de las duraciones de los párrafos coincide con la del archivo con una diferencia menor a 0,2 s.
10. Dado un adelanto 0, entonces solo se genera el bloque del punto de escucha.
11. Dado un párrafo con comillas, saltos de línea o caracteres de shell, entonces se narra como texto y no ejecuta nada.
12. Dada una voz nueva en la tabla, entonces se puede usar sin cambiar el código.
13. Dado el motor caído, entonces el servidor sigue respondiendo y el bloque queda `fallido`.
