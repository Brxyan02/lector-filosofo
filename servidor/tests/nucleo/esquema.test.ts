import { describe, expect, it } from "vitest";
import { abrirBase } from "../../src/nucleo/base-de-datos.ts";
import { aplicarMigraciones } from "../../src/nucleo/migraciones.ts";

const CARPETA = new URL("../../migraciones/", import.meta.url).pathname;

function baseMigrada() {
  const base = abrirBase(":memory:");
  aplicarMigraciones(base, CARPETA);
  return base;
}

describe("esquema base", () => {
  it("borra capítulos y párrafos al borrar el libro", () => {
    const base = baseMigrada();
    base.prepare("INSERT INTO libros (id, titulo, estado, creado) VALUES ('l1', 'T', 'listo', 'hoy')").run();
    base.prepare("INSERT INTO capitulos (id, libro_id, orden, titulo, incluido) VALUES ('c1', 'l1', 0, 'C', 1)").run();
    base.prepare("INSERT INTO parrafos (capitulo_id, orden, texto) VALUES ('c1', 0, 'hola')").run();
    base.prepare("DELETE FROM libros WHERE id = 'l1'").run();
    expect(base.prepare("SELECT COUNT(*) AS n FROM parrafos").get()?.n).toBe(0);
  });

  it("rechaza un estado de libro desconocido", () => {
    const base = baseMigrada();
    expect(() =>
      base.prepare("INSERT INTO libros (id, titulo, estado, creado) VALUES ('l1', 'T', 'raro', 'hoy')").run(),
    ).toThrow();
  });
});
