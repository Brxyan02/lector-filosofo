import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { enTransaccion, type BaseDeDatos } from "./base-de-datos.ts";

export function aplicarMigraciones(base: BaseDeDatos, carpeta: string): void {
  base.exec("CREATE TABLE IF NOT EXISTS migraciones (nombre TEXT PRIMARY KEY, aplicada TEXT NOT NULL)");
  const aplicadas = new Set(
    base
      .prepare("SELECT nombre FROM migraciones")
      .all()
      .map((fila) => String(fila.nombre)),
  );
  const archivos = readdirSync(carpeta)
    .filter((nombre) => /^\d+_.+\.sql$/.test(nombre))
    .sort();
  for (const nombre of archivos) {
    if (aplicadas.has(nombre)) continue;
    const sql = readFileSync(join(carpeta, nombre), "utf8");
    enTransaccion(base, () => {
      base.exec(sql);
      base.prepare("INSERT INTO migraciones (nombre, aplicada) VALUES (?, ?)").run(nombre, new Date().toISOString());
    });
  }
}
