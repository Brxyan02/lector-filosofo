import { contextoLimpieza } from "./limpieza/index.ts";
import { contextoNarracion } from "./narracion/index.ts";
import type { Contexto } from "./nucleo/index.ts";
import { contextoVinculacion } from "./vinculacion/index.ts";

export const contextos: Contexto[] = [
  contextoVinculacion,
  contextoLimpieza,
  contextoNarracion,
];
