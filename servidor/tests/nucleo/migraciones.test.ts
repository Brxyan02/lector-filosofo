import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { abrirBase } from "../../src/nucleo/base-de-datos.ts";
import { aplicarMigraciones } from "../../src/nucleo/migraciones.ts";

function carpetaCon(archivos: Record<string, string>): string {
  const carpeta = mkdtempSync(join(tmpdir(), "migraciones-"));
  for (const [nombre, sql] of Object.entries(archivos)) writeFileSync(join(carpeta, nombre), sql);
  return carpeta;
}

function tablas(base: ReturnType<typeof abrirBase>): string[] {
  const filas = base.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all();
  return filas.map((fila) => String(fila.name));
}

describe("migraciones", () => {
  it("aplica los archivos en orden numérico", () => {
    const base = abrirBase(":memory:");
    const carpeta = carpetaCon({
      "002_segunda.sql": "CREATE TABLE segunda (id INTEGER PRIMARY KEY, primera_id INTEGER REFERENCES primera(id));",
      "001_primera.sql": "CREATE TABLE primera (id INTEGER PRIMARY KEY);",
    });
    aplicarMigraciones(base, carpeta);
    expect(tablas(base)).toEqual(expect.arrayContaining(["primera", "segunda"]));
  });

  it("no repite una migración ya aplicada", () => {
    const base = abrirBase(":memory:");
    const carpeta = carpetaCon({ "001_primera.sql": "CREATE TABLE primera (id INTEGER PRIMARY KEY);" });
    aplicarMigraciones(base, carpeta);
    expect(() => {
      aplicarMigraciones(base, carpeta);
    }).not.toThrow();
  });

  it("deja la base como estaba si una migración falla", () => {
    const base = abrirBase(":memory:");
    const carpeta = carpetaCon({
      "001_buena.sql": "CREATE TABLE buena (id INTEGER PRIMARY KEY);",
      "002_mala.sql": "CREATE TABLE a_medias (id INTEGER PRIMARY KEY); INSERT INTO no_existe VALUES (1);",
    });
    expect(() => {
      aplicarMigraciones(base, carpeta);
    }).toThrow();
    expect(tablas(base)).toContain("buena");
    expect(tablas(base)).not.toContain("a_medias");
  });

  it("activa las claves foráneas", () => {
    const base = abrirBase(":memory:");
    const filas = base.prepare("PRAGMA foreign_keys").all();
    expect(filas[0]?.foreign_keys).toBe(1);
  });
});
