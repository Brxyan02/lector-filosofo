# 06 — Reproductor

## Propósito

Reproducir las narraciones descargadas con controles completos, resaltar el párrafo que suena y seguir funcionando con la pantalla bloqueada.

## Reglas de negocio

1. Solo reproduce narraciones `guardadas`. Si el capítulo no está descargado, ofrece descargarlo.
2. Controles: reproducir y pausar, retroceder 15 s, avanzar 30 s, párrafo anterior y siguiente, y capítulo anterior y siguiente.
3. Velocidad: 0,75×, 1×, 1,25×, 1,5× y 2×. La velocidad se conserva entre sesiones y no cambia el tono de la voz.
4. El texto se muestra por párrafos y se resalta el párrafo que suena, con desplazamiento automático. Tocar un párrafo salta a su inicio.
5. El párrafo activo sale de las duraciones guardadas en la narración, no se calcula al vuelo.
6. Al terminar un capítulo narrado y descargado, pasa al siguiente. Si no está descargado, se detiene y avisa.
7. El audio sigue con la pantalla bloqueada y con la app en segundo plano.
8. La notificación del sistema muestra título del libro, capítulo y controles de pausa, retroceso y avance.
9. Si entra una llamada o otra app pide el audio, se pausa. Al terminar, no se reanuda sola.
10. Si se desconectan los auriculares, se pausa.
11. El texto de los párrafos se muestra siempre como texto plano, nunca como HTML.
12. Un contador de apagado opcional detiene la reproducción tras 15, 30 o 60 minutos.
13. El avance se guarda como indica `05-biblioteca`.

## Punto por confirmar

El audio en segundo plano en Android puede exigir una compilación propia con servicio en primer plano. Se confirma al construir el reproductor, con una prueba real en el celular con la pantalla bloqueada durante 10 minutos.

## Criterios de aceptación

1. Dado un capítulo guardado, cuando se pulsa reproducir, entonces suena y se resalta el primer párrafo.
2. Dado el audio en marcha, entonces el párrafo resaltado cambia cuando cambia el párrafo hablado.
3. Dado un toque en un párrafo, entonces el audio salta a su inicio.
4. Dada la pantalla bloqueada, entonces el audio continúa durante al menos 10 minutos y la notificación permite pausar.
5. Dado el cambio de velocidad a 1,5×, entonces la duración baja y el tono no cambia.
6. Dado el final de un capítulo con el siguiente descargado, entonces empieza el siguiente solo.
7. Dado el final de un capítulo con el siguiente sin descargar, entonces se detiene y avisa.
8. Dada una llamada entrante, entonces se pausa y no se reanuda sola.
9. Dado un texto con etiquetas HTML en un párrafo, entonces se ve como texto.
10. Dado el contador de apagado a 15 minutos, entonces se detiene al cumplirse.
