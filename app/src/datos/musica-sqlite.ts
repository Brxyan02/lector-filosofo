import { cancion } from "@lector/contratos";
import type { SQLiteDatabase } from "expo-sqlite";
import { z } from "zod";
import type { RepositorioMusica } from "../dominio/musica";
import { enteroNoNegativo } from "../dominio/validacion";

const filaEleccion = z.object({ cancionId: z.string(), nombre: z.string(), duracion: z.number(), bytes: z.number() })
  .transform((fila) => cancion.parse({ id: fila.cancionId, nombre: fila.nombre, duracion: fila.duracion, bytes: fila.bytes }));

export function crearRepositorioMusicaSqlite(base: SQLiteDatabase): RepositorioMusica {
  return {
    obtenerEleccion: async (libroId) => filaEleccion.nullable().parse(
      await base.getFirstAsync("SELECT cancionId, nombre, duracion, bytes FROM musica_libro WHERE libroId = ?", libroId)),
    async elegirCancion(libroId, valor) {
      if (valor === null) {
        await base.runAsync("DELETE FROM musica_libro WHERE libroId = ?", libroId);
        return;
      }
      const dato = cancion.parse(valor);
      await base.runAsync(`INSERT INTO musica_libro (libroId, cancionId, nombre, duracion, bytes) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(libroId) DO UPDATE SET cancionId = excluded.cancionId, nombre = excluded.nombre,
          duracion = excluded.duracion, bytes = excluded.bytes`, libroId, dato.id, dato.nombre, dato.duracion, dato.bytes);
    },
    async borrarEleccionDeLibro(libroId) {
      await base.runAsync("DELETE FROM musica_libro WHERE libroId = ?", libroId);
    },
    async borrarEleccionesDeCancion(cancionId) {
      await base.runAsync("DELETE FROM musica_libro WHERE cancionId = ?", cancionId);
    },
    async contarUsos(cancionId) {
      const fila = z.object({ total: enteroNoNegativo }).parse(
        await base.getFirstAsync("SELECT COUNT(*) AS total FROM musica_libro WHERE cancionId = ?", cancionId));
      return fila.total;
    },
  };
}
