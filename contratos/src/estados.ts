import { z } from "zod";

export const estadoLibro = z.enum(["procesando", "por-revisar", "listo", "con-error"]);
export type EstadoLibro = z.infer<typeof estadoLibro>;

export const estadoTrabajoNarracion = z.enum(["en-cola", "en-curso", "terminado", "fallido", "cancelado"]);
export type EstadoTrabajoNarracion = z.infer<typeof estadoTrabajoNarracion>;

export const estadoDescarga = z.enum(["pendiente", "descargando", "guardada", "fallida"]);
export type EstadoDescarga = z.infer<typeof estadoDescarga>;
