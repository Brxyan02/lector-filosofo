import type { BaseDeDatos } from "../../nucleo/index.ts";
import type { LineaCruda } from "../dominio/lineas.ts";
import { limpiar } from "../dominio/limpiar.ts";
import { guardarCapitulos } from "../infraestructura/capitulos-sqlite.ts";

export function procesarLibro(
  base: BaseDeDatos,
  libroId: string,
  lineas: readonly LineaCruda[],
  totalPaginas: number,
): void {
  guardarCapitulos(base, libroId, limpiar(lineas, totalPaginas));
}
