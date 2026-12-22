import { planLectura, type PlanLectura } from "@lector/contratos";
import { bloqueLocal, type ArchivosBloques, type BloqueLocal, type RepositorioBloques } from "../dominio/descargas-bloques";

export function crearRepositorioBloquesMemoria(): RepositorioBloques {
  const bloques = new Map<string, BloqueLocal>();
  const planes = new Map<string, PlanLectura>();
  return {
    guardarBloque(valor) {
      const dato = bloqueLocal.parse(valor);
      bloques.set(dato.bloqueId, dato);
      return Promise.resolve();
    },
    obtenerBloque: (id) => Promise.resolve(bloques.has(id) ? bloqueLocal.parse(bloques.get(id)) : null),
    listarBloques: (libroId) => Promise.resolve([...bloques.values()].filter((dato) => dato.libroId === libroId)
      .sort((a, b) => a.orden - b.orden || a.bloqueId.localeCompare(b.bloqueId)).map((dato) => bloqueLocal.parse(dato))),
    borrarBloque(id) {
      bloques.delete(id);
      return Promise.resolve();
    },
    borrarBloquesDeLibro(libroId) {
      for (const dato of bloques.values()) {
        if (dato.libroId === libroId) bloques.delete(dato.bloqueId);
      }
      return Promise.resolve();
    },
    bytesDeBloques: () => Promise.resolve([...bloques.values()].reduce((total, dato) => total + (dato.estado === "guardada" ? dato.bytes : 0), 0)),
    guardarPlan(plan) {
      const dato = planLectura.parse(plan);
      planes.set(dato.libroId, dato);
      return Promise.resolve();
    },
    obtenerPlan: (libroId) => Promise.resolve(planes.has(libroId) ? planLectura.parse(planes.get(libroId)) : null),
  };
}

export function crearArchivosBloquesMemoria(): ArchivosBloques {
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
          return Promise.resolve(`file:///bloques/${id}.m4a`);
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
