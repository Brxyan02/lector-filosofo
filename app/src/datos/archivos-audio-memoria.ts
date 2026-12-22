import type { ArchivosAudio } from "../dominio/descargas";

export function crearArchivosAudioMemoria(): ArchivosAudio {
  const temporales = new Map<string, Uint8Array>();
  const completos = new Map<string, Uint8Array>();
  return {
    crearTemporal(id) {
      let abierto = true;
      temporales.set(id, new Uint8Array());
      return {
        escribir(bloque, posicion) {
          const anterior = temporales.get(id);
          if (!abierto || anterior === undefined) throw new Error("El archivo no está abierto.");
          const copia = new Uint8Array(Math.max(anterior.byteLength, posicion + bloque.byteLength));
          copia.set(anterior);
          copia.set(bloque, posicion);
          temporales.set(id, copia);
        },
        cerrar() { abierto = false; },
        tamano: () => temporales.get(id)?.byteLength ?? 0,
        publicar() {
          const datos = temporales.get(id);
          if (abierto || datos === undefined) return Promise.reject(new Error("El archivo no está listo."));
          completos.set(id, datos);
          temporales.delete(id);
          return Promise.resolve(`${id}.m4a`);
        },
      };
    },
    borrar(id) {
      temporales.delete(id);
      completos.delete(id);
    },
    tamano: (id) => completos.get(id)?.byteLength ?? 0,
  };
}
