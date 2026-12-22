# 07 — Interfaz

## Propósito

Definir las cinco pantallas, la navegación y los temas, con una interfaz sencilla pensada para escuchar.

## Reglas de negocio

1. La app tiene cinco pantallas: Biblioteca, Añadir libro, Revisar texto, Reproductor y Ajustes.
2. Hay tema claro y oscuro. Por defecto sigue al sistema, y el usuario puede fijarlo en Ajustes.
3. La interfaz está en español.
4. Cada pantalla muestra estados claros: cargando, vacío y error, con un mensaje que explique qué hacer.
5. Los textos y los botones cumplen contraste mínimo AA y las zonas táctiles miden al menos 48 dp.
6. Todo control tiene una etiqueta accesible para el lector de pantalla.
7. Las acciones que borran algo piden confirmación.

## Pantallas

### Biblioteca
- Lista de libros con título, capítulos narrados y avance.
- Botón para añadir libro.
- Estado vacío: invita a añadir el primer libro.
- Un toque abre el libro en el reproductor, en su avance.
- Si el celular no está vinculado, muestra el aviso para ir a Ajustes.

### Añadir libro
- Selector de PDF del teléfono.
- Muestra la subida y el procesamiento.
- Si el PDF se rechaza, muestra el motivo en lenguaje claro.
- Al terminar, lleva a Revisar texto.

### Revisar texto
- Lista de capítulos con su texto limpio.
- Los capítulos omitidos aparecen marcados con su motivo y un interruptor para incluirlos.
- Cualquier capítulo se puede excluir.
- Botón para narrar los capítulos incluidos y el tiempo estimado.
- Muestra el avance de los trabajos de narración.

### Reproductor
- Texto por párrafos con el activo resaltado.
- Controles de `06-reproductor`, velocidad y contador de apagado.
- Si el capítulo no está descargado, botón de descargar.

### Ajustes
- Conexión: dirección del servidor, código de vinculación y estado.
- Voz: lista de voces y la elegida.
- Tema: sistema, claro u oscuro.
- Espacio ocupado por las descargas.

## Criterios de aceptación

1. Dado un celular sin vincular, cuando se abre la Biblioteca, entonces avisa y lleva a Ajustes.
2. Dado un código correcto en Ajustes, entonces el estado pasa a "Vinculado".
3. Dado un PDF rechazado, entonces la pantalla muestra el motivo.
4. Dado un libro con prólogo, entonces Revisar texto lo muestra omitido y se puede incluir.
5. Dado el tema oscuro, entonces todas las pantallas lo respetan.
6. Dado un lector de pantalla, entonces todos los botones tienen nombre.
7. Dada una acción de borrar, entonces se pide confirmación.
8. Dado el recorrido completo en el celular real (vincular, añadir, revisar, narrar, descargar, escuchar con la pantalla bloqueada), entonces funciona de principio a fin.
