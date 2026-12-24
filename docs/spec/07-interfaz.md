# 07 — Interfaz

## Propósito

Definir la navegación, las pantallas y los temas, con una interfaz sencilla pensada para escuchar.

## Reglas de negocio

1. Hay un menú lateral (hamburguesa, a la izquierda) con: perfil, Biblioteca, Ajustes y Salir (desvincula el teléfono, con confirmación). Añadir libro es un botón en la cabecera de la Biblioteca.
2. Hay tema claro y oscuro, que por defecto sigue al sistema.
3. La interfaz está en español. Cada pantalla muestra estados de carga, vacío y error con un mensaje que explique qué hacer.
4. Contraste mínimo AA, zonas táctiles de al menos 48 dp y etiqueta accesible en todo control.
5. Las acciones que borran algo piden confirmación.
6. La limpieza del texto es interna: el usuario nunca revisa ni edita texto.

## Pantallas

### Biblioteca (inicio)
- Sección "Escuchando ahora": libros con avance, ordenados por última escucha, con barra de avance.
- Sección "Favoritos".
- Sección "Todos los libros": cuadrícula de portadas con título, con desplazamiento vertical.
- Un toque abre el libro en el reproductor, en su avance. Una pulsación larga ofrece marcar favorito y borrar.
- Estado vacío que invita a añadir el primer PDF. Aviso si el celular no está vinculado.

### Añadir libro
- Selector de PDF, validación y subida con progreso. Mostrar el motivo claro si se rechaza.
- Al terminar de procesarse, el libro aparece en la Biblioteca. No hay pantalla de revisión.

### Perfil
- Nombre y foto (editables) y estadísticas: tiempo escuchado, libros terminados y libros en escucha.

### Reproductor
- Portada, título, parte actual, barra tipo YouTube con cortes y tramos sin generar, controles, velocidad y contador de apagado.
- Texto por párrafos con el activo resaltado. Si el usuario mueve la lista a mano, vuelve sola al párrafo que suena tras 6 segundos sin tocarla.
- Iconos para descargar el audio y elegir la canción de fondo; la ventana flotante de opciones del libro incluye "Descargar audio".

### Ajustes
- Conexión: dirección del servidor, código de vinculación y estado.
- Lectura: un interruptor por cada tipo de parte (prefacio, prólogo, introducción, notas, agradecimientos y otros); el contenido principal no tiene interruptor.
- Volumen de la lectura (60 % por defecto) y de la música de fondo (20 %), globales y relativos al volumen del sistema.
- Voz, tema y espacio ocupado por las descargas.

## Criterios de aceptación

1. Dado un celular sin vincular, cuando se abre la Biblioteca, entonces avisa y lleva a Ajustes.
2. Dado el menú lateral, entonces permite ir a Biblioteca, Perfil, Ajustes y Añadir libro.
3. Dados 20 libros, entonces la cuadrícula se desplaza y todas las portadas se ven.
4. Dado un libro con avance, entonces aparece en "Escuchando ahora".
5. Dado un favorito marcado, entonces aparece en "Favoritos".
6. Dado el interruptor de prólogo activado en Ajustes, entonces el prólogo aparece como parte del libro en el reproductor.
7. Dado el control de volumen de la música en Ajustes, cuando se cambia, entonces afecta a todos los libros.
8. Dado un PDF rechazado, entonces se muestra el motivo.
9. Dado el tema oscuro, entonces todas las pantallas lo respetan.
10. Dado un lector de pantalla, entonces todos los botones tienen nombre.
11. Dada una acción de borrar, entonces se pide confirmación.
12. Dado el recorrido completo en el celular real (vincular, añadir, ajustar, escuchar con la pantalla bloqueada), entonces funciona de principio a fin.
