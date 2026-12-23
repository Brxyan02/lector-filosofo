import { crearContextoDocumentos } from "./documentos/index.ts";
import { contextoLimpieza, procesarLibro } from "./limpieza/index.ts";
import { contextoMusica } from "./musica/index.ts";
import { contextoNarracion } from "./narracion/index.ts";
import type { Contexto } from "./nucleo/index.ts";
import { contextoVinculacion } from "./vinculacion/index.ts";

export const contextos: Contexto[] = [
  contextoVinculacion,
  crearContextoDocumentos({ procesarTexto: procesarLibro }),
  contextoLimpieza,
  contextoNarracion,
  contextoMusica,
];
