import type { Contexto } from "./nucleo/index.ts";
import { contextoLimpieza } from "./limpieza/index.ts";

export const contextos: Contexto[] = [
  contextoLimpieza,
];
