# 01 — Vinculación

## Propósito

Que solo el celular del dueño pueda usar el servidor del PC, sin cuentas ni contraseñas. El servidor muestra un código; el celular lo escribe una vez y queda vinculado.

## Reglas de negocio

1. El servidor genera un código de vinculación de 6 dígitos y lo muestra solo en la consola del PC.
2. El código es de un solo uso y caduca a los 5 minutos. Al usarse o caducar, deja de valer.
3. Tras 5 intentos fallidos seguidos, el servidor anula el código vigente y no genera otro durante 15 minutos.
4. Al vincular, el celular envía el código y el nombre del dispositivo. El servidor responde con una credencial aleatoria de al menos 256 bits.
5. El servidor guarda solo una huella de la credencial, nunca la credencial misma. El celular la guarda en el almacenamiento seguro del sistema.
6. Todas las peticiones, salvo la vinculación, exigen la credencial. Sin ella o con una inválida, el servidor responde 401 y no revela nada más.
7. Pueden existir hasta 3 dispositivos vinculados. Un cuarto se rechaza hasta revocar uno.
8. El dueño puede revocar un dispositivo desde la consola del PC. Su credencial deja de valer al instante.
9. El celular conoce la dirección del servidor porque el usuario la escribe en Ajustes (IP y puerto de la red local). El servidor escucha solo en la red local.
10. Nunca se registran en logs los códigos ni las credenciales.

## Datos

| Dato | Detalle |
|---|---|
| Código de vinculación | 6 dígitos, creado con aleatoriedad criptográfica, caducidad, usado sí o no |
| Dispositivo vinculado | Identificador, nombre (máximo 40 caracteres), huella de la credencial, fecha de vinculación |
| Intentos fallidos | Contador y hora de la última vez |

Se guardan en un archivo del servidor fuera del repositorio.

## Criterios de aceptación

1. Dado un código vigente, cuando el celular lo envía con un nombre válido, entonces recibe una credencial y el código deja de valer.
2. Dado un código ya usado, cuando se envía otra vez, entonces se rechaza.
3. Dado un código con más de 5 minutos, cuando se envía, entonces se rechaza.
4. Dados 5 códigos erróneos seguidos, entonces el código vigente se anula y durante 15 minutos no se acepta ninguna vinculación.
5. Dada una petición sin credencial o con una falsa, entonces recibe 401.
6. Dada una credencial válida, entonces la petición se atiende.
7. Dados 3 dispositivos vinculados, cuando llega un cuarto con código válido, entonces se rechaza.
8. Dado un dispositivo revocado, cuando usa su credencial, entonces recibe 401.
9. El nombre del dispositivo con más de 40 caracteres o con caracteres de control se rechaza.
10. Ningún log ni archivo del servidor contiene un código o una credencial en claro.
