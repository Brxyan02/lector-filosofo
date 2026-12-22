import { libro } from "@lector/contratos";
import type { SQLiteDatabase } from "expo-sqlite";
import { z } from "zod";
import {
  aplicarEscucha, aplicarTerminado, estadisticasDeInicio, estadoLocalInicial, estadoLocalLibro, type EstadoLocalLibro, type LibroInicio, type RepositorioInicio,
} from "../dominio/inicio";
import { nombrePerfil, type RepositorioPerfil } from "../dominio/perfil";
import { identificador } from "../dominio/validacion";

const bandera = z.union([z.literal(0), z.literal(1)]);
const filaInicio = libro.extend({
  favorito: bandera.nullable(),
  ultimaEscucha: z.string().nullable(),
  progreso: z.number().nullable(),
  terminado: bandera.nullable(),
}).transform((fila): LibroInicio => ({
  libro: libro.parse(fila),
  favorito: fila.favorito === 1,
  ultimaEscucha: fila.ultimaEscucha,
  progreso: fila.progreso ?? 0,
  terminado: fila.terminado === 1,
}));
const filaEstado = z.object({
  libroId: identificador, favorito: bandera, ultimaEscucha: z.string().nullable(), progreso: z.number(), terminado: bandera,
}).transform((fila): EstadoLocalLibro => estadoLocalLibro.parse({
  ...fila, favorito: fila.favorito === 1, terminado: fila.terminado === 1,
}));
const filaPerfil = z.object({ nombre: nombrePerfil, foto: z.string().nullable(), segundosEscuchados: z.number().nonnegative() });

export function crearRepositorioInicioSqlite(base: SQLiteDatabase, reloj: () => Date = () => new Date()): RepositorioInicio & RepositorioPerfil {
  const ahora = () => reloj().toISOString();

  async function actualizar(libroId: string, cambiar: (estado: EstadoLocalLibro) => EstadoLocalLibro) {
    const id = identificador.parse(libroId);
    await base.withExclusiveTransactionAsync(async (transaccion) => {
      const existe = await transaccion.getFirstAsync("SELECT id FROM libros WHERE id = ?", id);
      if (existe === null) throw new Error("El libro no está en la biblioteca.");
      const actual = filaEstado.nullable().parse(await transaccion.getFirstAsync("SELECT * FROM estado_libro WHERE libroId = ?", id));
      const nuevo = estadoLocalLibro.parse(cambiar(actual ?? estadoLocalInicial(id)));
      await transaccion.runAsync(`INSERT INTO estado_libro (libroId, favorito, ultimaEscucha, progreso, terminado) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(libroId) DO UPDATE SET favorito = excluded.favorito, ultimaEscucha = excluded.ultimaEscucha,
          progreso = excluded.progreso, terminado = excluded.terminado`,
      nuevo.libroId, nuevo.favorito ? 1 : 0, nuevo.ultimaEscucha, nuevo.progreso, nuevo.terminado ? 1 : 0);
    });
  }

  async function listarInicio() {
    return filaInicio.array().parse(await base.getAllAsync(`
      SELECT l.*, e.favorito, e.ultimaEscucha, e.progreso, e.terminado
      FROM libros l LEFT JOIN estado_libro e ON e.libroId = l.id
      ORDER BY l.creado DESC, l.id
    `));
  }

  return {
    listarInicio,
    marcarFavorito: (libroId, favorito) => actualizar(libroId, (estado) => ({ ...estado, favorito })),
    registrarEscucha: (libroId, progreso) => actualizar(libroId, (estado) => aplicarEscucha(estado, progreso, ahora())),
    marcarLibroTerminado: (libroId) => actualizar(libroId, (estado) => aplicarTerminado(estado, ahora())),
    async obtenerPerfil() {
      const { nombre, foto } = filaPerfil.parse(await base.getFirstAsync("SELECT nombre, foto, segundosEscuchados FROM perfil WHERE id = ?", 1));
      return { nombre, foto };
    },
    async guardarNombre(nombre) {
      await base.runAsync("UPDATE perfil SET nombre = ? WHERE id = ?", nombrePerfil.parse(nombre), 1);
    },
    async guardarFoto(foto) {
      await base.runAsync("UPDATE perfil SET foto = ? WHERE id = ?", z.string().min(1).nullable().parse(foto), 1);
    },
    async obtenerEstadisticas() {
      const { segundosEscuchados } = filaPerfil.parse(await base.getFirstAsync("SELECT nombre, foto, segundosEscuchados FROM perfil WHERE id = ?", 1));
      return { segundosEscuchados, ...estadisticasDeInicio(await listarInicio()) };
    },
    async registrarTiempoEscuchado(segundos) {
      const valido = z.number().nonnegative().parse(segundos);
      await base.runAsync("UPDATE perfil SET segundosEscuchados = segundosEscuchados + ? WHERE id = ?", valido, 1);
    },
  };
}
