import type { ArchivosBloques, GestorDescargasBloques, RepositorioBloques } from "../dominio/descargas-bloques";
import type { FuenteDeBloques } from "../dominio/reproductor";

export function crearFuenteDeBloques(
  gestor: GestorDescargasBloques, archivos: ArchivosBloques, repositorio: RepositorioBloques,
): FuenteDeBloques {
  return {
    uriLocal: (bloqueId) => gestor.uriLocal(bloqueId),
    asegurar(libroId, bloques) { void gestor.sincronizar(libroId, bloques).catch(() => undefined); },
    async descartar(bloqueId) {
      archivos.borrar(bloqueId);
      await repositorio.borrarBloque(bloqueId);
    },
    suscribir: (avisar) => gestor.suscribir(avisar),
  };
}
