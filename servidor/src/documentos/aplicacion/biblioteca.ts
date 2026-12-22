import type { Libro } from "@lector/contratos";
import type { BaseDeDatos } from "../../nucleo/index.ts";
import { PdfRechazado, tituloDesdeNombre, type LineaCruda, type TextoCrudo } from "../dominio/documento.ts";

export type ProcesarTexto = (base: BaseDeDatos, libroId: string, lineas: readonly LineaCruda[], totalPaginas: number) => void;

interface Libros {
  generarId(): string;
  guardarNuevo(libro: Libro): void;
  buscar: (id: string) => Libro | undefined;
  listar: () => Libro[];
  marcarListo(id: string, titulo: string, paginas: number): void;
  marcarError(id: string, motivo: string): void;
  borrar(id: string): boolean;
}

interface Archivos {
  guardarOriginal(id: string, datos: Uint8Array): Promise<void>;
  leerOriginal(id: string, signal: AbortSignal): Promise<Uint8Array>;
  guardarLineas(id: string, lineas: readonly LineaCruda[]): Promise<void>;
  generarPortada(id: string, signal: AbortSignal): Promise<void>;
  leerPortada(id: string): Promise<Buffer | undefined>;
  borrar(id: string): Promise<void>;
}

interface Opciones {
  libros: Libros;
  archivos: Archivos;
  extraer: (datos: Uint8Array, signal: AbortSignal) => Promise<TextoCrudo>;
  procesarTexto: (libroId: string, lineas: readonly LineaCruda[], totalPaginas: number) => void;
  cederTurno: () => Promise<void>;
}

export function crearBiblioteca({ libros, archivos, extraer, procesarTexto, cederTurno }: Opciones) {
  let cola = Promise.resolve();
  let activo: { id: string; control: AbortController; terminado: Promise<void> } | undefined;
  let pendientes = 0;
  let cerrando = false;
  const borrados = new Map<string, Promise<boolean>>();

  async function procesar(libro: Libro, signal: AbortSignal): Promise<void> {
    try {
      const datos = await archivos.leerOriginal(libro.id, signal);
      const { lineas, paginas, titulo } = await extraer(datos, signal);
      signal.throwIfAborted();
      await archivos.guardarLineas(libro.id, lineas);
      signal.throwIfAborted();
      procesarTexto(libro.id, lineas, paginas);
      await archivos.generarPortada(libro.id, signal).catch(() => undefined);
      signal.throwIfAborted();
      libros.marcarListo(libro.id, titulo ?? libro.titulo, paginas);
    } catch (error) {
      if (signal.aborted) return;
      const motivo = error instanceof PdfRechazado ? error.motivo : "No se pudo procesar el texto";
      libros.marcarError(libro.id, motivo);
    }
  }

  function encolar(id: string): void {
    pendientes++;
    cola = cola.then(async () => {
      await cederTurno();
      if (cerrando) return;
      const libro = libros.buscar(id);
      if (libro?.estado !== "procesando" || borrados.has(id)) return;
      const control = new AbortController();
      const terminado = procesar(libro, control.signal);
      activo = { id, control, terminado };
      try {
        await terminado;
      } finally {
        activo = undefined;
      }
    }).catch(() => undefined).finally(() => {
      pendientes--;
    });
  }

  return {
    buscar: libros.buscar,
    listar: libros.listar,
    pendientes: () => pendientes,
    leerPortada: (id: string) => archivos.leerPortada(id),
    reanudarPendientes() {
      for (const libro of libros.listar().reverse()) {
        if (libro.estado === "procesando") encolar(libro.id);
      }
    },
    async subir(nombre: string, datos: Uint8Array): Promise<Libro> {
      const id = libros.generarId();
      const libro: Libro = {
        id,
        titulo: tituloDesdeNombre(nombre),
        estado: "procesando",
        motivoError: null,
        paginas: 0,
        creado: new Date().toISOString(),
      };
      try {
        await archivos.guardarOriginal(id, datos);
        libros.guardarNuevo(libro);
      } catch (error) {
        await archivos.borrar(id);
        throw error;
      }
      encolar(id);
      return libro;
    },
    borrar(id: string): Promise<boolean> {
      const enCurso = borrados.get(id);
      if (enCurso !== undefined) return enCurso;
      if (libros.buscar(id) === undefined) return Promise.resolve(false);
      const borrado = Promise.resolve().then(async () => {
        if (activo?.id === id) {
          activo.control.abort();
          await activo.terminado;
        }
        await archivos.borrar(id);
        return libros.borrar(id);
      }).catch((error: unknown) => {
        if (libros.buscar(id)?.estado === "procesando") encolar(id);
        throw error;
      }).finally(() => {
        borrados.delete(id);
      });
      borrados.set(id, borrado);
      return borrado;
    },
    async detener() {
      cerrando = true;
      activo?.control.abort();
      await cola;
    },
  };
}
