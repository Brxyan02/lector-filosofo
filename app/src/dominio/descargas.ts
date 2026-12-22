import { ErrorApi, type ClienteApi, type EscribirBloqueAudio } from "../api";
import type { Descarga, RepositorioBiblioteca } from "./biblioteca";
import { identificador } from "./validacion";

interface TemporalAudio {
  escribir: EscribirBloqueAudio;
  cerrar(): void;
  tamano(): number;
  publicar(): Promise<string>;
}

export interface ArchivosAudio {
  crearTemporal(narracionId: string): TemporalAudio;
  borrar(narracionId: string): void;
  tamano(narracionId: string): number;
}

const operaciones = new WeakMap<RepositorioBiblioteca, Map<string, Promise<unknown>>>();

export function crearGestorDescargas(
  api: Pick<ClienteApi, "descargarAudioEn"> | null, archivos: ArchivosAudio, biblioteca: RepositorioBiblioteca,
) {
  const pendientes = operaciones.get(biblioteca) ?? new Map<string, Promise<unknown>>();
  operaciones.set(biblioteca, pendientes);

  function ejecutar<T>(id: string, accion: () => Promise<T>): Promise<T> {
    const anterior = pendientes.get(id);
    const siguiente = Promise.resolve(anterior).catch(() => undefined).then(accion).finally(() => {
      if (pendientes.get(id) === siguiente) pendientes.delete(id);
    });
    pendientes.set(id, siguiente);
    return siguiente;
  }

  function marcado(dato: Descarga, estado: Descarga["estado"]) {
    return biblioteca.guardarDescarga({ ...dato, archivoLocal: null, estado });
  }

  return {
    enCurso: (id: string) => pendientes.has(id),
    reconciliar(narracionId: string) {
      const id = identificador.parse(narracionId);
      if (pendientes.has(id)) return Promise.resolve();
      return ejecutar(id, async () => {
        const dato = await biblioteca.obtenerDescarga(id);
        if (dato?.estado !== "descargando") return;
        archivos.borrar(id);
        await marcado(dato, "fallida");
      });
    },
    descargar(narracionId: string) {
      const id = identificador.parse(narracionId);
      return ejecutar(id, async () => {
        if (api === null) throw new ErrorApi("NO_VINCULADO", "Vincula el dispositivo en Ajustes.");
        const dato = await biblioteca.obtenerDescarga(id);
        if (dato === null || dato.bytes < 1) throw new ErrorApi("sin-audio", "Aún no hay una narración para descargar.");
        if (dato.estado === "guardada" && archivos.tamano(id) === dato.bytes) return;
        await marcado(dato, "descargando");
        try {
          archivos.borrar(id);
          const temporal = archivos.crearTemporal(id);
          let posicionEsperada = 0;
          try {
            const tramo = await api.descargarAudioEn(id, async (bloque, posicion) => {
              if (posicion !== posicionEsperada || posicion + bloque.byteLength > dato.bytes) {
                throw new ErrorApi("RESPUESTA_INVALIDA", "El tramo de audio no coincide con la descarga.");
              }
              await temporal.escribir(bloque, posicion);
              posicionEsperada += bloque.byteLength;
            }, { desde: 0, bytesEsperados: dato.bytes });
            if (tramo.desde !== 0 || tramo.bytesTotales !== dato.bytes) {
              throw new ErrorApi("RESPUESTA_INVALIDA", "El tamaño del audio no coincide con la descarga.");
            }
          } finally {
            temporal.cerrar();
          }
          if (temporal.tamano() !== dato.bytes) {
            throw new ErrorApi("RESPUESTA_INVALIDA", "El tamaño del archivo guardado no coincide con la descarga.");
          }
          const archivoLocal = await temporal.publicar();
          await biblioteca.guardarDescarga({ ...dato, archivoLocal, estado: "guardada" });
        } catch (error) {
          try {
            archivos.borrar(id);
          } finally {
            await marcado(dato, "fallida");
          }
          throw error;
        }
      });
    },
    borrar(narracionId: string) {
      const id = identificador.parse(narracionId);
      return ejecutar(id, async () => {
        const dato = await biblioteca.obtenerDescarga(id);
        archivos.borrar(id);
        if (dato !== null) await marcado(dato, "pendiente");
      });
    },
  };
}
