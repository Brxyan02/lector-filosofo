import type { ClienteApi } from "../api";
import { archivosAudio } from "../datos/archivos-audio";
import { archivosBloques } from "../datos/archivos-bloques";
import type { RepositorioBiblioteca } from "../dominio/biblioteca";
import { crearGestorDescargas } from "../dominio/descargas";
import { crearGestorDescargasBloques, type RepositorioBloques } from "../dominio/descargas-bloques";
import { borrarLibro, sincronizarBiblioteca } from "../dominio/sincronizacion";
import { servicioPortadas } from "./portadas";

export function crearOperacionesLibro(api: ClienteApi, biblioteca: RepositorioBiblioteca, bloques?: RepositorioBloques) {
  const descargas = crearGestorDescargas(api, archivosAudio, biblioteca);
  const portadas = servicioPortadas(api);
  const gestorBloques = bloques === undefined ? null : crearGestorDescargasBloques({ api, archivos: archivosBloques, repositorio: bloques });
  const olvidarBloques = (libroId: string) => gestorBloques?.borrarDeLibro(libroId) ?? Promise.resolve();
  return {
    async borrar(libroId: string) {
      await olvidarBloques(libroId);
      await borrarLibro(api, biblioteca, descargas, libroId);
      await portadas.olvidar(libroId);
    },
    async sincronizar(signal: AbortSignal) {
      portadas.reintentarFallidas();
      await sincronizarBiblioteca(api, biblioteca, signal, {
        descargas, alEliminar: async (libroId) => {
          await olvidarBloques(libroId);
          await portadas.olvidar(libroId);
        },
      });
    },
  };
}
