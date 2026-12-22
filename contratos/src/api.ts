import { z } from "zod";
import { estadoLibro, estadoTrabajoNarracion } from "./estados.ts";

const textoSinControl = (maximo: number) =>
  z
    .string()
    .min(1)
    .max(maximo)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^\u0000-\u001f\u007f]+$/);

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
