import { libro, type Libro } from "@lector/contratos";
import { avance, capituloLocal, descarga, prepararDescarga, resumirLibro, trabajoLocal, type Avance, type CapituloLocal, type Descarga, type RepositorioBiblioteca } from "../dominio/biblioteca";
import { direccionServidor, vinculacionGuardada, type AlmacenSeguro, type Preferencias, type RepositorioPreferencias, type VinculacionGuardada } from "../dominio/conexion";
import type { RepositorioBloques } from "../dominio/descargas-bloques";
import { preferenciaTema } from "../dominio/tema";
import { identificador } from "../dominio/validacion";
import { crearRepositorioBloquesMemoria } from "./bloques-memoria";

export function crearAlmacenSeguroMemoria(): AlmacenSeguro {
  let guardada: VinculacionGuardada | null = null;
  return {
    leer: () => Promise.resolve(guardada === null ? null : { ...guardada }),
    guardar(vinculacion) {
      guardada = vinculacionGuardada.parse(vinculacion);
      return Promise.resolve();
    },
    borrar() {
      guardada = null;
      return Promise.resolve();
    },
  };
}

export function crearRepositorioMemoria(): RepositorioBiblioteca & RepositorioPreferencias & RepositorioBloques {
  const bloques = crearRepositorioBloquesMemoria();
  const libros = new Map<string, Libro>();
  const capitulos = new Map<string, CapituloLocal>();
  const descargas = new Map<string, Descarga>();
  const avances = new Map<string, Avance>();
  const preferencias: Preferencias = { direccion: null, tema: "sistema", vozId: null };
  const listarLibros = () => [...libros.values()].sort((a, b) => b.creado.localeCompare(a.creado) || a.id.localeCompare(b.id))
    .map((dato) => libro.parse(dato));
  function guardarCapitulo(valor: CapituloLocal) {
    const dato = capituloLocal.parse(valor);
    if (!libros.has(dato.libroId) || (capitulos.has(dato.id) && capitulos.get(dato.id)?.libroId !== dato.libroId)) {
      throw new Error("El capítulo debe pertenecer a un libro de la biblioteca.");
    }
    capitulos.set(dato.id, dato);
  }
  return {
    ...bloques,
    async guardarLibro(valor) {
      const dato = libro.parse(valor);
      libros.set(dato.id, dato);
      await Promise.resolve();
    },
    listarLibros: () => Promise.resolve(listarLibros()),
    listarResumenes: () => Promise.resolve(listarLibros().map((dato) => {
      const posicion = avances.get(dato.id);
      return {
        ...resumirLibro(dato, [...capitulos.values()], posicion === undefined ? null : avance.parse(posicion)),
        ordenCapituloAvance: posicion === undefined ? null : capitulos.get(posicion.capituloId)?.orden ?? null,
      };
    })),
    obtenerLibro: (id) => Promise.resolve(libros.has(id) ? libro.parse(libros.get(id)) : null),
    async borrarLibro(id) {
      libros.delete(id);
      avances.delete(id);
      await bloques.borrarBloquesDeLibro(id);
      for (const dato of capitulos.values()) {
        if (dato.libroId !== id) continue;
        capitulos.delete(dato.id);
        for (const valor of descargas.values()) {
          if (valor.capituloId === dato.id) descargas.delete(valor.narracionId);
        }
      }
      await Promise.resolve();
    },
    async guardarCapitulo(valor) {
      guardarCapitulo(valor);
      await Promise.resolve();
    },
    async guardarMetadatosCapitulo(valor) {
      const anterior = capitulos.get(valor.id);
      guardarCapitulo({ ...valor, estadoNarracion: anterior?.estadoNarracion ?? null, trabajo: anterior?.trabajo });
      await Promise.resolve();
    },
    async guardarTrabajo(valor) {
      const trabajo = trabajoLocal.parse(valor);
      const anterior = capitulos.get(trabajo.capituloId);
      if (anterior === undefined) throw new Error("El capítulo de la narración no existe.");
      guardarCapitulo({ ...anterior, estadoNarracion: trabajo.estado, trabajo });
      const pendiente = prepararDescarga(trabajo);
      if (pendiente !== null && !descargas.has(trabajo.id)) descargas.set(trabajo.id, descarga.parse(pendiente));
      await Promise.resolve();
    },
    listarCapitulos: (id) => Promise.resolve([...capitulos.values()]
      .filter((dato) => dato.libroId === id).sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id))
      .map((dato) => capituloLocal.parse(dato))),
    obtenerCapitulo: (id) => Promise.resolve(capitulos.has(id) ? capituloLocal.parse(capitulos.get(id)) : null),
    async guardarDescarga(valor) {
      const dato = descarga.parse(valor);
      if (!capitulos.has(dato.capituloId)) throw new Error("El capítulo de la descarga no existe.");
      descargas.set(dato.narracionId, dato);
      await Promise.resolve();
    },
    listarDescargas: (id) => Promise.resolve([...descargas.values()]
      .filter((dato) => dato.capituloId === id).sort((a, b) => a.narracionId.localeCompare(b.narracionId))
      .map((dato) => descarga.parse(dato))),
    obtenerDescarga: (id) => Promise.resolve(descargas.has(id) ? descarga.parse(descargas.get(id)) : null),
    borrarDescarga(id) {
      descargas.delete(id);
      return Promise.resolve();
    },
    bytesDescargados: async () => [...descargas.values()].reduce((total, dato) => total + (dato.estado === "guardada" ? dato.bytes : 0), 0)
      + await bloques.bytesDeBloques(),
    async guardarAvance(valor) {
      const dato = avance.parse(valor);
      if (capitulos.get(dato.capituloId)?.libroId !== dato.libroId) throw new Error("El capítulo no pertenece al libro del avance.");
      avances.set(dato.libroId, dato);
      await Promise.resolve();
    },
    obtenerAvance: (id) => Promise.resolve(avances.has(id) ? avance.parse(avances.get(id)) : null),
    guardarDireccion(valor) {
      preferencias.direccion = direccionServidor.parse(valor);
      return Promise.resolve();
    },
    guardarTema(valor) {
      preferencias.tema = preferenciaTema.parse(valor);
      return Promise.resolve();
    },
    guardarVoz(valor) {
      preferencias.vozId = identificador.nullable().parse(valor);
      return Promise.resolve();
    },
    obtenerPreferencias: () => Promise.resolve({ ...preferencias }),
  };
}
