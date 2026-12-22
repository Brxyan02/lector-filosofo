export { instalarAutenticacion } from "./autenticacion.ts";
export { abrirBase, enTransaccion, type BaseDeDatos } from "./base-de-datos.ts";
export { cargarConfiguracion, type Configuracion } from "./configuracion.ts";
export type { Contexto, Dependencias, VerificadorDeCredencial } from "./contexto.ts";
export { ErrorDeNegocio, instalarManejoDeErrores } from "./errores.ts";
export { aplicarMigraciones } from "./migraciones.ts";
export { esDireccionLocal, instalarSoloRedLocal } from "./red-local.ts";
