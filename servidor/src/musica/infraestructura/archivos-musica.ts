import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { Almacen } from "../aplicacion/musica.ts";

export function crearArchivosMusica(datos: string) {
  const carpeta = join(datos, "musica");
  const ruta = (id: string): string => join(carpeta, `${id}.m4a`);
  const almacen: Almacen = {
    async descartar(id: string): Promise<void> {
      await rm(ruta(id), { force: true });
    },
  };
  return { carpeta, ruta, almacen };
}
