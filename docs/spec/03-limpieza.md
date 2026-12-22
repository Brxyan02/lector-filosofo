# 03 — Limpieza

## Propósito

Convertir el texto crudo en texto limpio dividido en capítulos y párrafos, dejando solo el contenido principal del libro. Usa reglas propias, sin IA.

## Reglas de negocio

### Ruido de página

1. Se quitan las líneas que se repiten en el encabezado o el pie de al menos el 30 % de las páginas, comparándolas con los dígitos sustituidos por un marcador. Así `www.lectulandia.com - Página 41` y `Página 42` cuentan como la misma línea.
2. Se quitan los números de página sueltos.
3. Se quitan las notas al pie: líneas al final de la página con letra claramente más pequeña que el cuerpo.

### Renglones y párrafos

4. Los renglones cortados por el ancho de la página se unen en un solo párrafo.
5. Una palabra cortada con guion al final del renglón se reconstruye.
6. Un párrafo nuevo empieza tras un renglón terminado en punto con espacio vertical o sangría mayor a lo normal.

### Capítulos

7. Se detectan capítulos por títulos del tipo "Capítulo N", "Parte N", números romanos solos y líneas cortas en mayúsculas o con letra mayor al cuerpo.
8. Si no se detecta ninguno, el libro se divide en capítulos de unos 15 000 caracteres, cortando siempre en fin de párrafo.
9. Ningún capítulo queda vacío.

### Contenido que no es el principal

10. Se marcan como `omitido` y no se narran por defecto: portada, créditos y derechos, dedicatoria, índice, prefacio, prólogo, introducción, nota del editor o del traductor, agradecimientos, bibliografía, notas, apéndices y "sobre el autor".
11. Se detectan por el título de la sección, sin importar mayúsculas ni tildes, y por estar antes del primer capítulo de contenido.
12. El epílogo no se omite.
13. El usuario ve lo omitido en la revisión y puede incluirlo o excluir cualquier otro capítulo con un toque.

### Texto narrable

14. Los espacios dobles y los caracteres de control se eliminan.
15. El texto limpio no contiene marcas, URL ni datos del sitio de descarga.

## Datos

| Dato | Detalle |
|---|---|
| Capítulo | Libro, orden, título, incluido o `omitido`, motivo del omitido |
| Párrafo | Capítulo, orden, texto |

## Criterios de aceptación

1. Dado el PDF de prueba, entonces ninguna línea limpia contiene `lectulandia` ni `Página` seguida de número.
2. Dada una página con solo un número, entonces no deja rastro en el texto.
3. Dado un renglón terminado en `pa-` y el siguiente empezando en `labra`, entonces el texto limpio contiene `palabra`.
4. Dado un libro con "Prólogo" antes del primer capítulo, entonces el prólogo queda `omitido` con su motivo.
5. Dado un libro con "Prefacio", "Agradecimientos" e "Índice", entonces los tres quedan `omitidos`.
6. Dado un libro con "Epílogo", entonces se incluye.
7. Dado un libro sin títulos de capítulo, entonces se divide en trozos de unos 15 000 caracteres sin cortar un párrafo.
8. Dado un capítulo omitido, cuando el usuario lo incluye en la revisión, entonces entra en la narración.
9. Dado un libro de 180 páginas, entonces se limpia en menos de 10 segundos.
10. Dado un texto sin ruido, entonces la limpieza no lo modifica.
