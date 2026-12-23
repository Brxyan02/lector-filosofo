import { z } from "zod";
import { estadoLibro, estadoTrabajoNarracion } from "./estados.ts";

const textoSinControl = (maximo: number) =>
  z
    .string()
    .min(1)
    .max(maximo)
    .regex(/^\P{Cc}+$/u);

export const codigoVinculacion = z.string().regex(/^\d{6}$/);

export const solicitudVinculacion = z.object({
  codigo: codigoVinculacion,
  nombre: textoSinControl(40),
});
export type SolicitudVinculacion = z.infer<typeof solicitudVinculacion>;

export const respuestaVinculacion = z.object({
  dispositivoId: z.string(),
  credencial: z.string(),
});
export type RespuestaVinculacion = z.infer<typeof respuestaVinculacion>;

export const libro = z.object({
  id: z.string(),
  titulo: z.string(),
  estado: estadoLibro,
  motivoError: z.string().nullable(),
  paginas: z.number().int().nonnegative(),
  creado: z.string(),
});
export type Libro = z.infer<typeof libro>;

export const listaLibros = z.array(libro);

export const tipoCapitulo = z.enum([
  "contenido",
  "prefacio",
  "prologo",
  "introduccion",
  "nota",
  "agradecimientos",
  "otro",
]);
export type TipoCapitulo = z.infer<typeof tipoCapitulo>;

export const capitulo = z.object({
  id: z.string(),
  libroId: z.string(),
  orden: z.number().int().nonnegative(),
  titulo: z.string(),
  incluido: z.boolean(),
  motivoOmitido: z.string().nullable(),
  parrafos: z.array(z.string()),
});
export type Capitulo = z.infer<typeof capitulo>;

export const listaCapitulos = z.array(capitulo);

export const actualizacionCapitulo = z.object({ incluido: z.boolean() });
export type ActualizacionCapitulo = z.infer<typeof actualizacionCapitulo>;

export const voz = z.object({
  id: z.string(),
  nombre: z.string(),
  idioma: z.string(),
});
export type Voz = z.infer<typeof voz>;

export const listaVoces = z.array(voz);

export const solicitudNarracion = z.object({
  capituloId: z.string(),
  vozId: z.string(),
});
export type SolicitudNarracion = z.infer<typeof solicitudNarracion>;

export const audioNarracion = z.object({
  bytes: z.number().int().positive(),
  duracionTotal: z.number().positive(),
  duracionesParrafos: z.array(z.number().nonnegative()),
});
export type AudioNarracion = z.infer<typeof audioNarracion>;

export const trabajoNarracion = z.object({
  id: z.string(),
  capituloId: z.string(),
  vozId: z.string(),
  estado: estadoTrabajoNarracion,
  parrafosHechos: z.number().int().nonnegative(),
  parrafosTotales: z.number().int().nonnegative(),
  motivoFallo: z.string().nullable(),
  audio: audioNarracion.nullable(),
});
export type TrabajoNarracion = z.infer<typeof trabajoNarracion>;

export const errorApi = z.object({
  codigo: z.string(),
  mensaje: z.string(),
});
export type ErrorApi = z.infer<typeof errorApi>;

export const ajustesLectura = z.object({
  leerPrefacio: z.boolean(),
  leerPrologo: z.boolean(),
  leerIntroduccion: z.boolean(),
  leerNotas: z.boolean(),
  leerAgradecimientos: z.boolean(),
  leerOtros: z.boolean(),
  adelanto: z.number().int().min(0).max(10),
});
export type AjustesLectura = z.infer<typeof ajustesLectura>;

export const AJUSTES_LECTURA_POR_DEFECTO: AjustesLectura = {
  leerPrefacio: false,
  leerPrologo: false,
  leerIntroduccion: false,
  leerNotas: false,
  leerAgradecimientos: false,
  leerOtros: false,
  adelanto: 2,
};

export const estadoBloque = z.enum(["pendiente", "en-cola", "generando", "listo", "fallido"]);
export type EstadoBloque = z.infer<typeof estadoBloque>;

export const bloque = z.object({
  id: z.string(),
  capituloId: z.string(),
  orden: z.number().int().nonnegative(),
  parrafoInicio: z.number().int().nonnegative(),
  parrafoFin: z.number().int().nonnegative(),
  caracteres: z.number().int().positive(),
  estado: estadoBloque,
  duracionEstimada: z.number().positive(),
  duracion: z.number().positive().nullable(),
  duracionesParrafos: z.array(z.number().nonnegative()).nullable(),
  bytes: z.number().int().positive().nullable(),
  motivoFallo: z.string().nullable(),
});
export type Bloque = z.infer<typeof bloque>;

export const seccionLectura = z.object({
  capituloId: z.string(),
  titulo: z.string(),
  tipo: tipoCapitulo,
  orden: z.number().int().nonnegative(),
  bloques: z.array(bloque),
});
export type SeccionLectura = z.infer<typeof seccionLectura>;

export const planLectura = z.object({
  libroId: z.string(),
  vozId: z.string(),
  secciones: z.array(seccionLectura),
  duracionEstimadaTotal: z.number().nonnegative(),
  duracionListaTotal: z.number().nonnegative(),
});
export type PlanLectura = z.infer<typeof planLectura>;

export const solicitudEscucha = z.object({
  capituloId: z.string(),
  parrafo: z.number().int().nonnegative(),
  vozId: z.string().optional(),
});
export type SolicitudEscucha = z.infer<typeof solicitudEscucha>;

export const cancion = z.object({
  id: z.string(),
  nombre: z.string().min(1).max(80),
  duracion: z.number().positive(),
  bytes: z.number().int().positive(),
});
export type Cancion = z.infer<typeof cancion>;

export const listaCanciones = z.object({ canciones: z.array(cancion) });
export type ListaCanciones = z.infer<typeof listaCanciones>;
