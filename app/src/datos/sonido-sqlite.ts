import type { SQLiteDatabase } from "expo-sqlite";
import { ajustesDeSonido, type RepositorioSonido } from "../dominio/sonido";

export function crearRepositorioSonidoSqlite(base: SQLiteDatabase): RepositorioSonido {
  return {
    async obtenerSonido() {
      return ajustesDeSonido.parse(await base.getFirstAsync("SELECT volumenLectura, volumenFondo FROM preferencias WHERE id = ?", 1));
    },
    async guardarSonido(ajustes) {
      const dato = ajustesDeSonido.parse(ajustes);
      await base.runAsync("UPDATE preferencias SET volumenLectura = ?, volumenFondo = ? WHERE id = ?",
        dato.volumenLectura, dato.volumenFondo, 1);
    },
  };
}
