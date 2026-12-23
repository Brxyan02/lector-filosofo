import { cancion, listaCanciones, type Cancion } from "@lector/contratos";
import type { BaseDeDatos } from "../../nucleo/index.ts";
import type { Repositorio } from "../aplicacion/musica.ts";

export function crearMusicaSqlite(base: BaseDeDatos): Repositorio {
  const insertar = base.prepare("INSERT INTO musica (id, nombre, duracion, bytes, creado) VALUES (?, ?, ?, ?, ?)");
  const buscar = base.prepare("SELECT id, nombre, duracion, bytes FROM musica WHERE id = ?");
  const listar = base.prepare("SELECT id, nombre, duracion, bytes FROM musica ORDER BY creado ASC, rowid ASC");
  const borrar = base.prepare("DELETE FROM musica WHERE id = ?");

  return {
    guardar(nueva: Cancion, creado: string): void {
      insertar.run(nueva.id, nueva.nombre, nueva.duracion, nueva.bytes, creado);
    },
    buscar(id: string): Cancion | undefined {
      const fila = buscar.get(id);
      return fila === undefined ? undefined : cancion.parse(fila);
    },
    listar: (): Cancion[] => listaCanciones.parse({ canciones: listar.all() }).canciones,
    borrar: (id: string): boolean => Number(borrar.run(id).changes) > 0,
  };
}
