# 03 — Limpieza

## Propósito

Convertir el texto crudo en texto limpio dividido en capítulos y párrafos, y clasificar cada parte por tipo. Es un proceso interno: el usuario no revisa el texto. Qué partes se leen lo deciden los ajustes globales de lectura (ver `04-narracion`). Usa reglas propias, sin IA.

## Reglas de negocio

### Ruido de página

1. Se quitan las líneas que se repiten en el encabezado o el pie de al menos el 30 % de las páginas, comparándolas con los dígitos sustituidos por un marcador. Así `www.lectulandia.com - Página 41` y `Página 42` cuentan como la misma línea.
2. Se quitan los números de página sueltos.
3. Se quitan las notas al pie: líneas al final de la página con letra claramente más pequeña que el cuerpo.

### Renglones y párrafos

4. Los renglones cortados por el ancho de la página se unen en un solo párrafo.
5. Una palabra cortada con guion al final del renglón se reconstruye.
6. Un párrafo nuevo empieza tras un renglón terminado en punto con espacio vertical, sangría mayor a lo normal o un renglón final claramente más corto que el ancho habitual seguido de una oración nueva.
6b. Un párrafo de más de unos 800 caracteres se parte en grupos de frases completas.

### Capítulos

7. Se detectan capítulos por títulos del tipo "Capítulo N", "Parte N", números romanos solos y líneas cortas con letra mayor al cuerpo o en mayúsculas aisladas con espacio vertical alrededor. Una línea que termina en ":" o es una abreviatura de iniciales ("H. T.:") nunca es título. "Primera parte" y similares cuentan como título principal.
8. Si no se detecta ninguno, el libro se divide en capítulos de unos 15 000 caracteres, cortando siempre en fin de párrafo.
9. Ningún capítulo queda vacío.

### Contenido que no es el principal

10. Se marcan como `omitido` y no se narran por defecto: portada, créditos y derechos, dedicatoria, índice, prefacio, prólogo, introducción, nota del editor o del traductor, agradecimientos, bibliografía, notas, apéndices y "sobre el autor".
11. Se detectan porque el título de la sección empieza por esas palabras ("Prólogo a la primera edición", "Nota al texto"), sin importar mayúsculas ni tildes, y por estar antes del primer capítulo de contenido. La sección omitida incluye los títulos diminutos (menos de 600 caracteres, p. ej. el autor del prólogo) que le siguen hasta el siguiente capítulo de contenido.
12. El epílogo no se omite.
13. Cada capítulo recibe un tipo: `contenido`, `prefacio`, `prologo`, `introduccion`, `nota` (nota del editor, del traductor, al texto, notas finales), `agradecimientos` u `otro` (portada, créditos, dedicatoria, índice, bibliografía, apéndice, sobre el autor). Solo el contenido principal es `contenido`. El usuario decide en Ajustes, de forma global, qué tipos se leen.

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
8. Dado un capítulo omitido, cuando el usuario activa en Ajustes el interruptor de su tipo, entonces entra en la narración.
9. Dado un libro de 180 páginas, entonces se limpia en menos de 10 segundos.
10. Dado un texto sin ruido, entonces la limpieza no lo modifica.
