import type { BaseDeDatos } from "../../nucleo/index.ts";
import type { DependenciasVinculacion, Reloj } from "../aplicacion/puertos.ts";
import { criptografia } from "./criptografia.ts";
import { crearRepositorioVinculacion } from "./repositorio-sqlite.ts";

export function crearDependenciasVinculacion(base: BaseDeDatos, reloj: Reloj = Date.now): DependenciasVinculacion {
  base.exec("PRAGMA busy_timeout = 1000");
  return { repositorio: crearRepositorioVinculacion(base), criptografia, reloj };
}
