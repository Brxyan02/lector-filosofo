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

export async function sincronizarBiblioteca(
  api: Pick<ClienteApi, "listarLibros" | "listarCapitulos">, biblioteca: RepositorioBiblioteca, signal?: AbortSignal,
) {
  const libros = await api.listarLibros();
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
  api: Pick<ClienteApi, "borrarLibro">, biblioteca: RepositorioBiblioteca,
  descargas: { borrar(narracionId: string): Promise<void> }, libroId: string,
) {
  try {
    await api.borrarLibro(libroId);
  } catch (error) {
    if (!(error instanceof ErrorApi && error.estado === 404 && error.codigo === "no-encontrado" && error.message === "Libro no encontrado")) throw error;
  }
  for (const capitulo of await biblioteca.listarCapitulos(libroId)) {
    for (const descarga of await biblioteca.listarDescargas(capitulo.id)) await descargas.borrar(descarga.narracionId);
  }
  await biblioteca.borrarLibro(libroId);
}
