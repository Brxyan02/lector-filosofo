import { contextoNarracion } from "./narracion/index.ts";
import type { Contexto } from "./nucleo/index.ts";
import { contextoVinculacion } from "./vinculacion/index.ts";

export const contextos: Contexto[] = [contextoVinculacion, contextoNarracion];
