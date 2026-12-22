import type { ClienteApi } from "../api";
import { archivosAudio } from "../datos/archivos-audio";
import type { RepositorioBiblioteca } from "../dominio/biblioteca";
import { crearGestorDescargas } from "../dominio/descargas";
import { borrarLibro, sincronizarBiblioteca } from "../dominio/sincronizacion";
import { servicioPortadas } from "./portadas";

export function crearOperacionesLibro(api: ClienteApi, biblioteca: RepositorioBiblioteca) {
  const descargas = crearGestorDescargas(api, archivosAudio, biblioteca);
  const portadas = servicioPortadas(api);
  return {
    async borrar(libroId: string) {
      await borrarLibro(api, biblioteca, descargas, libroId);
      await portadas.olvidar(libroId);
    },
    async sincronizar(signal: AbortSignal) {
      portadas.reintentarFallidas();
      await sincronizarBiblioteca(api, biblioteca, signal, {
        descargas, alEliminar: (libroId) => portadas.olvidar(libroId),
      });
    },
  };
}
