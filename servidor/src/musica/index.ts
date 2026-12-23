import { randomUUID } from "node:crypto";
import type { Contexto } from "../nucleo/index.ts";
import { crearMusica, type Preparador } from "./aplicacion/musica.ts";
import { crearArchivosMusica } from "./infraestructura/archivos-musica.ts";
import { crearMusicaSqlite } from "./infraestructura/musica-sqlite.ts";
import { crearPreparadorFfmpeg } from "./infraestructura/preparador-ffmpeg.ts";
import { registrarRutasMusica } from "./infraestructura/rutas-musica.ts";

export function crearContextoMusica(preparadorExterno?: Preparador): Contexto {
  return {
    nombre: "musica",
    registrar(servidor, { base, configuracion }) {
      const archivos = crearArchivosMusica(configuracion.datos);
      const musica = crearMusica({
        repositorio: crearMusicaSqlite(base),
        almacen: archivos.almacen,
        preparador: preparadorExterno ?? crearPreparadorFfmpeg(archivos.carpeta, archivos.ruta),
        generarId: randomUUID,
        ahora: () => new Date(),
      });
      registrarRutasMusica(servidor, musica, archivos.ruta);
    },
  };
}

export const contextoMusica: Contexto = crearContextoMusica();
