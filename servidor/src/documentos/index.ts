import { setImmediate } from "node:timers/promises";
import type { Contexto } from "../nucleo/index.ts";
import { crearBiblioteca, type ProcesarTexto } from "./aplicacion/biblioteca.ts";
import { extraerPdfAislado } from "./infraestructura/aislar-extraccion.ts";
import { crearArchivosLibro } from "./infraestructura/archivos-libro.ts";
import { crearLibrosSqlite } from "./infraestructura/libros-sqlite.ts";
import { registrarRutasDocumentos } from "./infraestructura/rutas-documentos.ts";

export function crearContextoDocumentos({ procesarTexto }: { procesarTexto: ProcesarTexto }): Contexto {
  return {
    nombre: "documentos",
    registrar(servidor, { base, configuracion }) {
      void servidor.register((documentos, _opciones, listo) => {
        const biblioteca = crearBiblioteca({
          libros: crearLibrosSqlite(base),
          archivos: crearArchivosLibro(configuracion.datos),
          extraer: extraerPdfAislado,
          procesarTexto: (id, lineas, paginas) => {
            procesarTexto(base, id, lineas, paginas);
          },
          cederTurno: setImmediate,
        });
        registrarRutasDocumentos(documentos, biblioteca);
        documentos.addHook("onClose", () => biblioteca.detener());
        biblioteca.reanudarPendientes();
        listo();
      });
    },
  };
}
