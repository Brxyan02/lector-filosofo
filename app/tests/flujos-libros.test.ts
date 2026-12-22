import type { Libro, TrabajoNarracion } from "@lector/contratos";
import { describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../src/api";
import { crearRepositorioMemoria } from "../src/datos/memoria";
import { crearArchivosAudioMemoria } from "../src/datos/archivos-audio-memoria";
import { borrarLibro, sincronizarBiblioteca } from "../src/dominio/sincronizacion";
import { crearGestorDescargas } from "../src/dominio/descargas";
import { esperarRevision, maximoBytesPdf, mensajeError, validarPdfSeleccionado } from "../src/dominio/importacion";
import { crearRevision, estimarMinutosNarracion } from "../src/dominio/revision";

const libro: Libro = { id: "libro", titulo: "Un libro", estado: "por-revisar", motivoError: null, paginas: 10, creado: "2026-01-01" };
const capitulo = { id: "capitulo", libroId: libro.id, titulo: "Capítulo I", orden: 0, incluido: true, motivoOmitido: null, parrafos: ["a".repeat(180)] };
const trabajo: TrabajoNarracion = {
  id: "narracion", capituloId: capitulo.id, vozId: "voz", estado: "terminado",
  parrafosHechos: 1, parrafosTotales: 1, motivoFallo: null, audio: { bytes: 3, duracionTotal: 1, duracionesParrafos: [1] },
};
const posicion = { libroId: libro.id, capituloId: capitulo.id, parrafo: 0, segundo: 1, fecha: "2026-01-01T00:00:00Z" };

async function preparar() {
  const biblioteca = crearRepositorioMemoria();
  await biblioteca.guardarLibro(libro);
  await biblioteca.guardarCapitulo({ ...capitulo, estadoNarracion: null });
  return biblioteca;
}

describe("importación", () => {
  it("valida tamaño y tipo antes de leer", () => {
    expect(() => { validarPdfSeleccionado("application/pdf", maximoBytesPdf); }).not.toThrow();
    expect(() => { validarPdfSeleccionado("application/pdf", maximoBytesPdf + 1); }).toThrow(/50 MB/);
    expect(() => { validarPdfSeleccionado("image/png", 50); }).toThrow(/PDF/);
    expect(() => { validarPdfSeleccionado("application/pdf", 0); }).toThrow(/vacío/);
  });

  it("termina al recibir el resultado y explica los rechazos", async () => {
    const rechazado: Libro = { ...libro, estado: "con-error", motivoError: "PDF sin texto seleccionable" };
    const obtenerLibro = vi.fn().mockResolvedValueOnce({ ...libro, estado: "procesando" }).mockResolvedValue(rechazado);
    await expect(esperarRevision({ obtenerLibro }, libro.id, { intervaloMs: 1 })).resolves.toEqual(rechazado);
    expect(obtenerLibro).toHaveBeenCalledTimes(2);
    expect(mensajeError(new ErrorApi("pdf-demasiado-grande", ""))).toMatch(/50 MB/);
  });

  it("cancela y limita incluso una consulta que no contesta", async () => {
    const obtenerLibro = () => new Promise<Libro>(() => undefined);
    const control = new AbortController();
    const cancelable = esperarRevision({ obtenerLibro }, libro.id, { signal: control.signal });
    control.abort(new Error("Cancelado"));
    await expect(cancelable).rejects.toThrow("Cancelado");
    await expect(esperarRevision({ obtenerLibro }, libro.id, { limiteMs: 1 })).rejects.toThrow(/Biblioteca/);
  });
});

describe("biblioteca y revisión", () => {
  it("sincroniza los capítulos sin perder la narración o la posición local", async () => {
    const biblioteca = await preparar();
    await biblioteca.guardarCapitulo({ ...capitulo, estadoNarracion: "terminado", trabajo });
    await biblioteca.guardarAvance(posicion);
    await sincronizarBiblioteca({
      listarLibros: () => Promise.resolve([{ ...libro, titulo: "Nuevo título" }]),
      listarCapitulos: () => Promise.resolve([capitulo]),
    }, biblioteca);
    expect(await biblioteca.listarResumenes()).toEqual([expect.objectContaining({ incluidos: 1, narrados: 1, avance: posicion })]);
    expect(await biblioteca.obtenerCapitulo(capitulo.id)).toMatchObject({ trabajo });
  });

  it("encola solo capítulos incluidos que todavía necesitan audio, y guarda los resultados del sondeo", async () => {
    const biblioteca = await preparar();
    await biblioteca.guardarCapitulo({ ...capitulo, id: "omitido", orden: 1, incluido: false, estadoNarracion: null });
    const crearNarracion = vi.fn().mockResolvedValue({ ...trabajo, estado: "en-cola", audio: null, parrafosHechos: 0 });
    const obtenerNarracion = vi.fn().mockResolvedValue(trabajo);
    const revision = crearRevision({ crearNarracion, obtenerNarracion, cancelarNarracion: vi.fn(), establecerInclusion: vi.fn() }, biblioteca);
    expect(estimarMinutosNarracion([capitulo])).toBe(1);
    await revision.narrar(libro.id, "voz");
    await revision.narrar(libro.id, "voz");
    expect(crearNarracion).toHaveBeenCalledTimes(1);
    await revision.consultarTrabajos(libro.id);
    expect(obtenerNarracion).toHaveBeenCalledWith(trabajo.id, undefined);
    expect(await biblioteca.obtenerCapitulo(capitulo.id)).toMatchObject({ estadoNarracion: "terminado", trabajo });
    expect(await biblioteca.obtenerDescarga(trabajo.id)).toMatchObject({ estado: "pendiente", audio: trabajo.audio });
  });

  it("refleja la cancelación y actualiza la inclusión aunque PATCH no devuelva cuerpo", async () => {
    const biblioteca = await preparar();
    const enCola: TrabajoNarracion = { ...trabajo, estado: "en-cola", audio: null };
    await biblioteca.guardarCapitulo({ ...capitulo, trabajo: enCola, estadoNarracion: "en-cola" });
    const revision = crearRevision({
      crearNarracion: vi.fn(), obtenerNarracion: vi.fn().mockResolvedValue({ ...enCola, estado: "cancelado" }),
      cancelarNarracion: vi.fn().mockResolvedValue(undefined), establecerInclusion: vi.fn().mockResolvedValue(undefined),
    }, biblioteca);
    await revision.cancelar(trabajo.id, capitulo.id);
    await revision.incluir(capitulo.id, false);
    expect(await biblioteca.obtenerCapitulo(capitulo.id)).toMatchObject({
      estadoNarracion: "cancelado", incluido: false, motivoOmitido: "Excluido en la revisión",
    });
  });

  it("borra libro, archivos y avance solo cuando el servidor confirma", async () => {
    const biblioteca = await preparar();
    await biblioteca.guardarAvance(posicion);
    const borrarDescarga = vi.fn().mockResolvedValue(undefined);
    await biblioteca.guardarDescarga({ narracionId: trabajo.id, capituloId: capitulo.id, archivoLocal: null, estado: "pendiente", bytes: 3 });
    await expect(borrarLibro({ borrarLibro: vi.fn().mockRejectedValue(new Error("Sin conexión")) }, biblioteca,
      { borrar: borrarDescarga }, libro.id)).rejects.toThrow();
    await expect(borrarLibro({ borrarLibro: vi.fn().mockRejectedValue(new ErrorApi("no-encontrado", "No encontrado", 404)) },
      biblioteca, { borrar: borrarDescarga }, libro.id)).rejects.toThrow("No encontrado");
    expect(await biblioteca.obtenerAvance(libro.id)).toEqual(posicion);
    await borrarLibro({ borrarLibro: vi.fn().mockResolvedValue(undefined) }, biblioteca, { borrar: borrarDescarga }, libro.id);
    expect(borrarDescarga).toHaveBeenCalledWith(trabajo.id);
    expect(await biblioteca.obtenerAvance(libro.id)).toBeNull();
  });
});

describe("descargas", () => {
  it("solo publica un archivo completo y mide el espacio ocupado sin alterar el avance", async () => {
    const biblioteca = await preparar();
    const archivos = crearArchivosAudioMemoria();
    await biblioteca.guardarAvance(posicion);
    await biblioteca.guardarDescarga({ narracionId: trabajo.id, capituloId: capitulo.id, archivoLocal: null, estado: "pendiente", bytes: 3 });
    const gestor = crearGestorDescargas({
      async descargarAudioEn(_id, escribir) {
        await escribir(new Uint8Array([1, 2]), 0);
        expect(await biblioteca.bytesDescargados()).toBe(0);
        await escribir(new Uint8Array([3]), 2);
        return { desde: 0, bytesTotales: 3 };
      },
    }, archivos, biblioteca);
    await gestor.descargar(trabajo.id);
    expect(await biblioteca.obtenerDescarga(trabajo.id)).toMatchObject({ estado: "guardada", archivoLocal: "narracion.m4a" });
    expect(await biblioteca.bytesDescargados()).toBe(3);
    await gestor.borrar(trabajo.id);
    expect(archivos.tamano(trabajo.id)).toBe(0);
    expect(await biblioteca.bytesDescargados()).toBe(0);
    expect(await biblioteca.obtenerAvance(libro.id)).toEqual(posicion);
  });

  it.each(["interrumpida", "incompleta"])("marca fallida una descarga %s y reintenta desde cero", async (modo) => {
    const biblioteca = await preparar();
    const archivos = crearArchivosAudioMemoria();
    await biblioteca.guardarDescarga({ narracionId: trabajo.id, capituloId: capitulo.id, archivoLocal: null, estado: "pendiente", bytes: 3 });
    let intento = 0;
    const gestor = crearGestorDescargas({
      async descargarAudioEn(_id, escribir, opciones) {
        expect(opciones).toEqual({ desde: 0, bytesEsperados: 3 });
        await escribir(new Uint8Array([1, 2]), 0);
        intento++;
        if (intento === 1 && modo === "interrumpida") throw new Error("Sin conexión");
        if (intento > 1) await escribir(new Uint8Array([3]), 2);
        return { desde: 0, bytesTotales: 3 };
      },
    }, archivos, biblioteca);
    await expect(gestor.descargar(trabajo.id)).rejects.toThrow();
    expect(await biblioteca.obtenerDescarga(trabajo.id)).toMatchObject({ estado: "fallida", archivoLocal: null });
    expect(archivos.tamano(trabajo.id)).toBe(0);
    await gestor.descargar(trabajo.id);
    expect(await biblioteca.bytesDescargados()).toBe(3);
  });

  it("permite volver a borrar si no se pudo eliminar el archivo", async () => {
    const biblioteca = await preparar();
    const archivos = crearArchivosAudioMemoria();
    await biblioteca.guardarDescarga({
      narracionId: trabajo.id, capituloId: capitulo.id, archivoLocal: "narracion.m4a", estado: "guardada", bytes: 3,
    });
    const gestor = crearGestorDescargas(null, { ...archivos, borrar: () => { throw new Error("No se pudo borrar."); } }, biblioteca);
    await expect(gestor.borrar(trabajo.id)).rejects.toThrow("No se pudo borrar.");
    expect(await biblioteca.obtenerDescarga(trabajo.id)).toMatchObject({ estado: "guardada" });
    expect(await biblioteca.bytesDescargados()).toBe(3);
  });

  it("limpia el archivo no confirmado al volver a abrir el libro", async () => {
    const biblioteca = await preparar();
    const archivos = crearArchivosAudioMemoria();
    const temporal = archivos.crearTemporal(trabajo.id);
    await temporal.escribir(new Uint8Array([1, 2, 3]), 0);
    temporal.cerrar();
    await temporal.publicar();
    await biblioteca.guardarDescarga({ narracionId: trabajo.id, capituloId: capitulo.id, archivoLocal: null, estado: "descargando", bytes: 3 });
    const gestor = crearGestorDescargas(null, archivos, biblioteca);
    await gestor.reconciliar(trabajo.id);
    expect(archivos.tamano(trabajo.id)).toBe(0);
    expect(await biblioteca.obtenerDescarga(trabajo.id)).toMatchObject({ estado: "fallida" });
  });
});
