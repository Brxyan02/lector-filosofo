import type { Contexto } from "./nucleo/index.ts";
import { contextoLimpieza } from "./limpieza/index.ts";
import { contextoNarracion } from "./narracion/index.ts";

export const contextos: Contexto[] = [
  contextoLimpieza,
  contextoNarracion,
];
