import { cancion, type Cancion } from "@lector/contratos";
import type { ArchivosCanciones, RepositorioMusica } from "../dominio/musica";

export function crearRepositorioMusicaMemoria(): RepositorioMusica {
  const elecciones = new Map<string, Cancion>();
  return {
    obtenerEleccion: (libroId) => Promise.resolve(elecciones.has(libroId) ? cancion.parse(elecciones.get(libroId)) : null),
    async elegirCancion(libroId, valor) {
      if (valor === null) elecciones.delete(libroId);
      else elecciones.set(libroId, cancion.parse(valor));
      await Promise.resolve();
    },
    borrarEleccionDeLibro(libroId) {
      elecciones.delete(libroId);
      return Promise.resolve();
    },
    borrarEleccionesDeCancion(cancionId) {
      for (const [libroId, valor] of elecciones) {
        if (valor.id === cancionId) elecciones.delete(libroId);
      }
      return Promise.resolve();
    },
    contarUsos: (cancionId) => Promise.resolve([...elecciones.values()].filter((valor) => valor.id === cancionId).length),
  };
}

export function crearArchivosCancionesMemoria(): ArchivosCanciones & { sembrarParcial(cancionId: string, datos: Uint8Array): void; existe(cancionId: string): boolean } {
  const parciales = new Map<string, Uint8Array>();
  const completos = new Map<string, Uint8Array>();
  return {
    crearTemporal(id, reanudar) {
      let abierto = true;
      if (!reanudar) parciales.set(id, new Uint8Array());
      return {
        escribir(bloque, posicion) {
          const anterior = parciales.get(id) ?? new Uint8Array();
          if (!abierto) throw new Error("El archivo no está abierto.");
          if (posicion !== anterior.byteLength) throw new Error("El bloque de audio llegó fuera de orden.");
          const copia = new Uint8Array(posicion + bloque.byteLength);
          copia.set(anterior);
          copia.set(bloque, posicion);
          parciales.set(id, copia);
        },
        cerrar() { abierto = false; },
        tamano: () => parciales.get(id)?.byteLength ?? 0,
        publicar() {
          const datos = parciales.get(id);
          if (abierto || datos === undefined) return Promise.reject(new Error("El archivo no está listo."));
          completos.set(id, datos);
          parciales.delete(id);
          return Promise.resolve(`file:///musica/${id}.m4a`);
        },
      };
    },
    tamanoParcial: (id) => parciales.get(id)?.byteLength ?? 0,
    tamano: (id) => completos.get(id)?.byteLength ?? 0,
    uri: (id) => `file:///musica/${id}.m4a`,
    borrar(id) {
      parciales.delete(id);
      completos.delete(id);
    },
    sembrarParcial(id, datos) { parciales.set(id, datos); },
    existe: (id) => completos.has(id) || parciales.has(id),
  };
}
