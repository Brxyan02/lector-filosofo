import { planLectura } from "@lector/contratos";
import type { SQLiteDatabase } from "expo-sqlite";
import { z } from "zod";
import { bloqueLocal, type RepositorioBloques } from "../dominio/descargas-bloques";
import { enteroNoNegativo } from "../dominio/validacion";

const filaPlan = z.object({ plan: z.string() });

export function crearRepositorioBloquesSqlite(base: SQLiteDatabase): RepositorioBloques {
  return {
    async guardarBloque(valor) {
      const dato = bloqueLocal.parse(valor);
      await base.runAsync(`INSERT INTO bloques_descargados (bloqueId, libroId, capituloId, orden, bytes, estado, archivoLocal)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(bloqueId) DO UPDATE SET libroId = excluded.libroId, capituloId = excluded.capituloId, orden = excluded.orden,
          bytes = excluded.bytes, estado = excluded.estado, archivoLocal = excluded.archivoLocal`,
      dato.bloqueId, dato.libroId, dato.capituloId, dato.orden, dato.bytes, dato.estado, dato.archivoLocal);
    },
    obtenerBloque: async (id) => bloqueLocal.nullable().parse(
      await base.getFirstAsync("SELECT * FROM bloques_descargados WHERE bloqueId = ?", id)),
    listarBloques: async (libroId) => bloqueLocal.array().parse(
      await base.getAllAsync("SELECT * FROM bloques_descargados WHERE libroId = ? ORDER BY orden, bloqueId", libroId)),
    async borrarBloque(id) {
      await base.runAsync("DELETE FROM bloques_descargados WHERE bloqueId = ?", id);
    },
    async borrarBloquesDeLibro(libroId) {
      await base.runAsync("DELETE FROM bloques_descargados WHERE libroId = ?", libroId);
    },
    async bytesDeBloques() {
      const fila = z.object({ total: enteroNoNegativo }).parse(
        await base.getFirstAsync("SELECT COALESCE(SUM(bytes), 0) AS total FROM bloques_descargados WHERE estado = ?", "guardada"),
      );
      return fila.total;
    },
    async guardarPlan(plan) {
      const dato = planLectura.parse(plan);
      await base.runAsync(`INSERT INTO planes_lectura (libroId, plan, actualizado) VALUES (?, ?, ?)
        ON CONFLICT(libroId) DO UPDATE SET plan = excluded.plan, actualizado = excluded.actualizado`,
      dato.libroId, JSON.stringify(dato), new Date().toISOString());
    },
    async obtenerPlan(libroId) {
      const fila = await base.getFirstAsync("SELECT plan FROM planes_lectura WHERE libroId = ?", libroId);
      if (fila === null) return null;
      const resultado = planLectura.safeParse(JSON.parse(filaPlan.parse(fila).plan));
      return resultado.success ? resultado.data : null;
    },
  };
}
