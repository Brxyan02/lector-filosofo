import { audioNarracion, capitulo, estadoDescarga, estadoTrabajoNarracion, trabajoNarracion, type Capitulo, type Libro, type TrabajoNarracion } from "@lector/contratos";
import { z } from "zod";
import { enteroNoNegativo, identificador } from "./validacion";

export const trabajoLocal = trabajoNarracion.extend({ id: identificador, capituloId: identificador, vozId: identificador });
export const capituloLocal = capitulo.extend({
  id: identificador,
  libroId: identificador,
  estadoNarracion: estadoTrabajoNarracion.nullable(),
  trabajo: trabajoLocal.optional(),
});
export type CapituloLocal = z.infer<typeof capituloLocal>;

export const descarga = z.object({
  narracionId: identificador,
  capituloId: identificador,
  archivoLocal: z.string().min(1).nullable(),
  bytes: enteroNoNegativo,
  estado: estadoDescarga,
  audio: audioNarracion.optional(),
}).refine((valor) => valor.estado !== "guardada" || (valor.archivoLocal !== null && valor.bytes > 0
  && (valor.audio === undefined || valor.audio.bytes === valor.bytes)));
export type Descarga = z.infer<typeof descarga>;

export const avance = z.object({
  libroId: identificador,
  capituloId: identificador,
  parrafo: enteroNoNegativo,
  segundo: z.number().nonnegative(),
  fecha: z.iso.datetime(),
});
export type Avance = z.infer<typeof avance>;

export interface ResumenLibro {
  libro: Libro;
  incluidos: number;
  narrados: number;
  avance: Avance | null;
  ordenCapituloAvance: number | null;
}

export interface RepositorioBiblioteca {
  guardarLibro(libro: Libro): Promise<void>;
  listarLibros(): Promise<Libro[]>;
  listarResumenes(): Promise<ResumenLibro[]>;
  obtenerLibro(libroId: string): Promise<Libro | null>;
  borrarLibro(libroId: string): Promise<void>;
  guardarCapitulo(capitulo: CapituloLocal): Promise<void>;
  guardarMetadatosCapitulo(capitulo: Capitulo): Promise<void>;
  guardarTrabajo(trabajo: TrabajoNarracion): Promise<void>;
  listarCapitulos(libroId: string): Promise<CapituloLocal[]>;
  obtenerCapitulo(capituloId: string): Promise<CapituloLocal | null>;
  guardarDescarga(descarga: Descarga): Promise<void>;
  listarDescargas(capituloId: string): Promise<Descarga[]>;
  obtenerDescarga(narracionId: string): Promise<Descarga | null>;
  borrarDescarga(narracionId: string): Promise<void>;
  bytesDescargados(): Promise<number>;
  guardarAvance(avance: Avance): Promise<void>;
  obtenerAvance(libroId: string): Promise<Avance | null>;
}

export function prepararDescarga(trabajo: TrabajoNarracion): Descarga | null {
  if (trabajo.estado !== "terminado" || trabajo.audio === null) return null;
  return {
    narracionId: trabajo.id, capituloId: trabajo.capituloId, archivoLocal: null,
    bytes: trabajo.audio.bytes, estado: "pendiente", audio: trabajo.audio,
  };
}

export function resumirLibro(libro: Libro, capitulos: readonly CapituloLocal[], avance: Avance | null) {
  const incluidos = capitulos.filter((capitulo) => capitulo.libroId === libro.id && capitulo.incluido);
  return {
    libro,
    incluidos: incluidos.length,
    narrados: incluidos.filter((capitulo) => capitulo.estadoNarracion === "terminado").length,
    avance,
  };
}
