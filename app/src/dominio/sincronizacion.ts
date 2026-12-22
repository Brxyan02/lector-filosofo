import type { Capitulo } from "@lector/contratos";
import { ErrorApi, type ClienteApi } from "../api";
import type { RepositorioBiblioteca } from "./biblioteca";

export async function guardarCapitulos(
  biblioteca: RepositorioBiblioteca, libroId: string, nuevos: readonly Capitulo[], signal?: AbortSignal,
) {
  if (nuevos.some((capitulo) => capitulo.libroId !== libroId)) {
    throw new ErrorApi("RESPUESTA_INVALIDA", "El servidor devolvió capítulos de otro libro.");
  }
  for (const capitulo of nuevos) {
    if (signal?.aborted) return;
    await biblioteca.guardarMetadatosCapitulo(capitulo);
  }
}

export interface LimpiezaLibro {
  borrar(narracionId: string): Promise<void>;
}

export async function olvidarLibro(biblioteca: RepositorioBiblioteca, descargas: LimpiezaLibro, libroId: string) {
  for (const capitulo of await biblioteca.listarCapitulos(libroId)) {
    for (const descarga of await biblioteca.listarDescargas(capitulo.id)) await descargas.borrar(descarga.narracionId);
  }
  await biblioteca.borrarLibro(libroId);
}

export interface OpcionesSincronizacion {
  signal?: AbortSignal;
  alEliminar?: (libroId: string) => Promise<void>;
  descargas?: LimpiezaLibro;
}

export async function sincronizarBiblioteca(
  api: Pick<ClienteApi, "listarLibros" | "listarCapitulos">, biblioteca: RepositorioBiblioteca, signal?: AbortSignal,
  { alEliminar, descargas }: Omit<OpcionesSincronizacion, "signal"> = {},
) {
  const libros = await api.listarLibros();
  if (signal?.aborted) return;
  const vigentes = new Set(libros.map((libro) => libro.id));
  for (const local of await biblioteca.listarLibros()) {
    if (vigentes.has(local.id)) continue;
    await olvidarLibro(biblioteca, descargas ?? { borrar: () => Promise.resolve() }, local.id);
    await alEliminar?.(local.id);
  }
  const fallos: unknown[] = [];
  for (const libro of libros) {
    if (signal?.aborted) return;
    await biblioteca.guardarLibro(libro);
    if (libro.estado === "procesando" || libro.estado === "con-error") continue;
    try {
      const capitulos = await api.listarCapitulos(libro.id);
      if (signal?.aborted) return;
      await guardarCapitulos(biblioteca, libro.id, capitulos, signal);
    } catch (error) {
      fallos.push(error);
    }
  }
  if (fallos.length > 0) throw fallos[0];
}

export async function borrarLibro(
  api: Pick<ClienteApi, "borrarLibro">, biblioteca: RepositorioBiblioteca, descargas: LimpiezaLibro, libroId: string,
) {
  try {
    await api.borrarLibro(libroId);
  } catch (error) {
    if (!(error instanceof ErrorApi && error.estado === 404 && error.codigo === "no-encontrado" && error.message === "Libro no encontrado")) throw error;
  }
  await olvidarLibro(biblioteca, descargas, libroId);
}
