import { describe, expect, it } from "vitest";
import { crearRepositorioMemoria } from "../src/datos/memoria";
import { resumirLibro } from "../src/dominio/biblioteca";

const libro = { id: "l1", titulo: "Ensayo: 'Así se lee'", estado: "listo" as const, paginas: 12, creado: "2026-01-01", motivoError: null };
const capitulo = { id: "c1", libroId: libro.id, titulo: "Capítulo", orden: 0, incluido: true, motivoOmitido: null, parrafos: ["Texto"] };
const avance = { libroId: libro.id, capituloId: capitulo.id, parrafo: 14, segundo: 31.5, fecha: "2026-01-01T00:00:00.000Z" };
const descarga = { narracionId: "n1", capituloId: capitulo.id, archivoLocal: "file:///ejemplo.m4a", bytes: 192, estado: "guardada" as const };

describe("repositorio de biblioteca", () => {
  it("conserva el avance cuando se borra una descarga y borra sus datos al eliminar el libro", async () => {
    const repositorio = crearRepositorioMemoria();
    await repositorio.guardarLibro(libro);
    await repositorio.guardarCapitulo({ ...capitulo, estadoNarracion: "terminado" });
    await repositorio.guardarAvance(avance);
    await repositorio.guardarDescarga(descarga);
    expect(await repositorio.listarLibros()).toEqual([libro]);
    expect(await repositorio.listarResumenes()).toEqual([
      { libro, incluidos: 1, narrados: 1, avance, ordenCapituloAvance: 0 },
    ]);
    expect(await repositorio.bytesDescargados()).toBe(192);
    expect(await repositorio.obtenerDescarga("n1")).toEqual(descarga);
    await repositorio.borrarDescarga("n1");
    expect(await repositorio.bytesDescargados()).toBe(0);
    expect(await repositorio.obtenerAvance(libro.id)).toEqual(avance);
    await repositorio.guardarDescarga(descarga);
    await repositorio.borrarLibro(libro.id);
    expect(await repositorio.listarLibros()).toEqual([]);
    expect(await repositorio.listarCapitulos(libro.id)).toEqual([]);
    expect(await repositorio.obtenerDescarga("n1")).toBeNull();
    expect(await repositorio.obtenerAvance(libro.id)).toBeNull();
  });

  it("excluye del espacio las descargas incompletas y conserva las referencias", async () => {
    const repositorio = crearRepositorioMemoria();
    await expect(repositorio.guardarDescarga(descarga)).rejects.toThrow();
    await repositorio.guardarLibro(libro);
    await repositorio.guardarCapitulo({ ...capitulo, estadoNarracion: null });
    await repositorio.guardarDescarga({ ...descarga, estado: "descargando", archivoLocal: null });
    expect(await repositorio.bytesDescargados()).toBe(0);
    await expect(repositorio.guardarAvance({ ...avance, libroId: "otro" })).rejects.toThrow();
    await expect(repositorio.guardarAvance({ ...avance, segundo: -1 })).rejects.toThrow();
  });

  it("resume únicamente los capítulos incluidos y terminados", () => {
    const otros = [
      { ...capitulo, id: "c2", incluido: false, estadoNarracion: "terminado" as const },
      { ...capitulo, id: "c3", estadoNarracion: "en-curso" as const },
    ];
    expect(resumirLibro(libro, [{ ...capitulo, estadoNarracion: "terminado" }, ...otros], avance))
      .toEqual({ libro, incluidos: 2, narrados: 1, avance });
  });
});
