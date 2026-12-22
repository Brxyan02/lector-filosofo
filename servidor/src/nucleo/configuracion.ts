import { resolve } from "node:path";

export interface Configuracion {
  readonly datos: string;
  readonly puerto: number;
}

export function cargarConfiguracion(entorno: NodeJS.ProcessEnv): Configuracion {
  const puerto = Number(entorno.PUERTO ?? 3000);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw new Error("PUERTO inválido");
  return { datos: resolve(entorno.DATOS ?? "datos"), puerto };
}
