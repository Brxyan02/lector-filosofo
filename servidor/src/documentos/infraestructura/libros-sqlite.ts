import { randomUUID } from "node:crypto";
import { libro, listaLibros, type Libro } from "@lector/contratos";
import type { BaseDeDatos } from "../../nucleo/index.ts";

export function crearLibrosSqlite(base: BaseDeDatos) {
  const insertar = base.prepare("INSERT INTO libros (id, titulo, estado, paginas, creado) VALUES (?, ?, ?, ?, ?)");
  const buscar = base.prepare("SELECT id, titulo, estado, motivo_error AS motivoError, paginas, creado FROM libros WHERE id = ?");
  const listar = base.prepare("SELECT id, titulo, estado, motivo_error AS motivoError, paginas, creado FROM libros ORDER BY creado DESC, rowid DESC");
  const revisar = base.prepare("UPDATE libros SET estado = ?, titulo = ?, paginas = ? WHERE id = ? AND estado = ?");
  const error = base.prepare("UPDATE libros SET estado = ?, motivo_error = ? WHERE id = ? AND estado = ?");
  const borrar = base.prepare("DELETE FROM libros WHERE id = ?");

  return {
    generarId: randomUUID,
    guardarNuevo(nuevo: Libro): void {
      insertar.run(nuevo.id, nuevo.titulo, nuevo.estado, nuevo.paginas, nuevo.creado);
    },
    buscar(id: string): Libro | undefined {
      const fila = buscar.get(id);
      return fila === undefined ? undefined : libro.parse(fila);
    },
    listar: (): Libro[] => listaLibros.parse(listar.all()),
    prepararRevision(id: string, titulo: string, paginas: number): void {
      revisar.run("por-revisar", titulo, paginas, id, "procesando");
    },
    marcarError(id: string, motivo: string): void {
      error.run("con-error", motivo, id, "procesando");
    },
    borrar: (id: string): boolean => Number(borrar.run(id).changes) > 0,
  };
}
