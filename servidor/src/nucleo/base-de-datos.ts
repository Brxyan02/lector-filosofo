import { DatabaseSync } from "node:sqlite";

export type BaseDeDatos = DatabaseSync;

export function abrirBase(ruta: string): BaseDeDatos {
  const base = new DatabaseSync(ruta);
  base.exec("PRAGMA foreign_keys = ON");
  return base;
}

export function enTransaccion<T>(base: BaseDeDatos, trabajo: () => T): T {
  base.exec("BEGIN");
  try {
    const resultado = trabajo();
    base.exec("COMMIT");
    return resultado;
  } catch (error) {
    base.exec("ROLLBACK");
    throw error;
  }
}
