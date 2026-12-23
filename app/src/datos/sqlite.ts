import { capitulo, libro } from "@lector/contratos";
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { z } from "zod";
import { avance, capituloLocal, descarga, prepararDescarga, trabajoLocal, type RepositorioBiblioteca } from "../dominio/biblioteca";
import { direccionServidor, type RepositorioPreferencias } from "../dominio/conexion";
import { velocidades, type RepositorioPreferenciasReproduccion } from "../dominio/reproductor";
import type { RepositorioBloques } from "../dominio/descargas-bloques";
import { preferenciaTema } from "../dominio/tema";
import { enteroNoNegativo, identificador } from "../dominio/validacion";
import { crearRepositorioBloquesSqlite } from "./bloques-sqlite";
import { crearRepositorioInicioSqlite } from "./inicio-sqlite";
import { migrar } from "./migraciones";
import { crearRepositorioMusicaSqlite } from "./musica-sqlite";
import { crearRepositorioSonidoSqlite } from "./sonido-sqlite";

const filaCapitulo = capitulo.extend({
  incluido: z.union([z.literal(0), z.literal(1)]),
  parrafos: z.string(),
  estadoNarracion: capituloLocal.shape.estadoNarracion,
  trabajo: z.string().nullable(),
}).transform((fila) => capituloLocal.parse({
  ...fila, incluido: fila.incluido === 1, parrafos: JSON.parse(fila.parrafos) as unknown,
  trabajo: fila.trabajo === null ? undefined : JSON.parse(fila.trabajo) as unknown,
}));

const filaDescarga = z.object({
  narracionId: identificador,
  capituloId: identificador,
  archivoLocal: z.string().nullable(),
  bytes: enteroNoNegativo,
  estado: z.string(),
  audio: z.string().nullable(),
}).transform((fila) => descarga.parse({ ...fila, audio: fila.audio === null ? undefined : JSON.parse(fila.audio) as unknown }));

const filaPreferencias = z.object({ direccion: direccionServidor.nullable(), tema: preferenciaTema, vozId: identificador.nullable() });
const velocidadReproduccion = z.literal(velocidades);
const filaVelocidad = z.object({ velocidad: velocidadReproduccion });
const filaResumen = libro.extend({
  incluidos: enteroNoNegativo, narrados: enteroNoNegativo,
  capituloId: identificador.nullable(), ordenCapituloAvance: enteroNoNegativo.nullable(),
  parrafo: enteroNoNegativo.nullable(), segundo: z.number().nonnegative().nullable(), fecha: z.iso.datetime().nullable(),
}).transform((fila) => ({
  libro: libro.parse(fila),
  incluidos: fila.incluidos,
  narrados: fila.narrados,
  ordenCapituloAvance: fila.ordenCapituloAvance,
  avance: fila.capituloId === null ? null : avance.parse({ ...fila, libroId: fila.id }),
}));

export function crearRepositorioSqlite(base: SQLiteDatabase): RepositorioBiblioteca & RepositorioPreferencias & RepositorioPreferenciasReproduccion & RepositorioBloques {
  return {
    ...crearRepositorioBloquesSqlite(base),
    async guardarLibro(valor) {
      const dato = libro.parse(valor);
      await base.runAsync(`INSERT INTO libros (id, titulo, estado, motivoError, paginas, creado) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET titulo = excluded.titulo, estado = excluded.estado, motivoError = excluded.motivoError,
          paginas = excluded.paginas, creado = excluded.creado`, dato.id, dato.titulo, dato.estado, dato.motivoError, dato.paginas, dato.creado);
    },
    listarLibros: async () => libro.array().parse(await base.getAllAsync("SELECT * FROM libros ORDER BY creado DESC, id")),
    listarResumenes: async () => filaResumen.array().parse(await base.getAllAsync(`
      SELECT l.*,
        (SELECT COUNT(*) FROM capitulos c WHERE c.libroId = l.id AND c.incluido = ?) AS incluidos,
        (SELECT COUNT(*) FROM capitulos c WHERE c.libroId = l.id AND c.incluido = ? AND c.estadoNarracion = ?) AS narrados,
        a.capituloId, a.parrafo, a.segundo, a.fecha, ac.orden AS ordenCapituloAvance
      FROM libros l
      LEFT JOIN avances a ON a.libroId = l.id
      LEFT JOIN capitulos ac ON ac.id = a.capituloId
      ORDER BY l.creado DESC, l.id
    `, 1, 1, "terminado")),
    obtenerLibro: async (id) => libro.nullable().parse(await base.getFirstAsync("SELECT * FROM libros WHERE id = ?", id)),
    async borrarLibro(id) {
      await base.runAsync("DELETE FROM libros WHERE id = ?", id);
    },
    async guardarCapitulo(valor) {
      const dato = capituloLocal.parse(valor);
      const resultado = await base.runAsync(`INSERT INTO capitulos (id, libroId, orden, titulo, incluido, motivoOmitido, parrafos, estadoNarracion, trabajo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET orden = excluded.orden, titulo = excluded.titulo, incluido = excluded.incluido,
          motivoOmitido = excluded.motivoOmitido, parrafos = excluded.parrafos, estadoNarracion = excluded.estadoNarracion, trabajo = excluded.trabajo
        WHERE capitulos.libroId = excluded.libroId`, dato.id, dato.libroId, dato.orden, dato.titulo, dato.incluido ? 1 : 0,
      dato.motivoOmitido, JSON.stringify(dato.parrafos), dato.estadoNarracion, dato.trabajo === undefined ? null : JSON.stringify(dato.trabajo));
      if (resultado.changes === 0) throw new Error("El capítulo debe pertenecer a un libro de la biblioteca.");
    },
    async guardarMetadatosCapitulo(valor) {
      const dato = capituloLocal.parse({ ...valor, estadoNarracion: null });
      const resultado = await base.runAsync(`INSERT INTO capitulos (id, libroId, orden, titulo, incluido, motivoOmitido, parrafos)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET orden = excluded.orden, titulo = excluded.titulo, incluido = excluded.incluido,
          motivoOmitido = excluded.motivoOmitido, parrafos = excluded.parrafos
        WHERE capitulos.libroId = excluded.libroId`, dato.id, dato.libroId, dato.orden, dato.titulo, dato.incluido ? 1 : 0,
      dato.motivoOmitido, JSON.stringify(dato.parrafos));
      if (resultado.changes === 0) throw new Error("El capítulo debe pertenecer a un libro de la biblioteca.");
    },
    async guardarTrabajo(valor) {
      const trabajo = trabajoLocal.parse(valor);
      const pendiente = prepararDescarga(trabajo);
      if (pendiente !== null) {
        await base.withExclusiveTransactionAsync(async (transaccion) => {
          const resultado = await transaccion.runAsync("UPDATE capitulos SET estadoNarracion = ?, trabajo = ? WHERE id = ?",
            trabajo.estado, JSON.stringify(trabajo), trabajo.capituloId);
          if (resultado.changes === 0) throw new Error("El capítulo de la narración no existe.");
          await transaccion.runAsync(`INSERT INTO descargas (narracionId, capituloId, archivoLocal, bytes, estado, audio) VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(narracionId) DO NOTHING`,
          pendiente.narracionId, pendiente.capituloId, null, pendiente.bytes, pendiente.estado, JSON.stringify(pendiente.audio));
        });
      } else {
        const resultado = await base.runAsync("UPDATE capitulos SET estadoNarracion = ?, trabajo = ? WHERE id = ?",
          trabajo.estado, JSON.stringify(trabajo), trabajo.capituloId);
        if (resultado.changes === 0) throw new Error("El capítulo de la narración no existe.");
      }
    },
    listarCapitulos: async (id) => filaCapitulo.array().parse(await base.getAllAsync("SELECT * FROM capitulos WHERE libroId = ? ORDER BY orden, id", id)),
    obtenerCapitulo: async (id) => filaCapitulo.nullable().parse(await base.getFirstAsync("SELECT * FROM capitulos WHERE id = ?", id)),
    async guardarDescarga(valor) {
      const dato = descarga.parse(valor);
      await base.runAsync(`INSERT INTO descargas (narracionId, capituloId, archivoLocal, bytes, estado, audio) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(narracionId) DO UPDATE SET capituloId = excluded.capituloId, archivoLocal = excluded.archivoLocal,
          bytes = excluded.bytes, estado = excluded.estado, audio = excluded.audio`,
      dato.narracionId, dato.capituloId, dato.archivoLocal, dato.bytes, dato.estado, dato.audio === undefined ? null : JSON.stringify(dato.audio));
    },
    listarDescargas: async (id) => filaDescarga.array().parse(await base.getAllAsync("SELECT * FROM descargas WHERE capituloId = ? ORDER BY narracionId", id)),
    obtenerDescarga: async (id) => filaDescarga.nullable().parse(await base.getFirstAsync("SELECT * FROM descargas WHERE narracionId = ?", id)),
    async borrarDescarga(id) {
      await base.runAsync("DELETE FROM descargas WHERE narracionId = ?", id);
    },
    async bytesDescargados() {
      const fila = z.object({ total: enteroNoNegativo }).parse(await base.getFirstAsync(`SELECT
        (SELECT COALESCE(SUM(bytes), 0) FROM descargas WHERE estado = ?)
        + (SELECT COALESCE(SUM(bytes), 0) FROM bloques_descargados WHERE estado = ?) AS total`, "guardada", "guardada"));
      return fila.total;
    },
    async guardarAvance(valor) {
      const dato = avance.parse(valor);
      await base.runAsync(`INSERT INTO avances (libroId, capituloId, parrafo, segundo, fecha) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(libroId) DO UPDATE SET capituloId = excluded.capituloId, parrafo = excluded.parrafo,
          segundo = excluded.segundo, fecha = excluded.fecha`, dato.libroId, dato.capituloId, dato.parrafo, dato.segundo, dato.fecha);
    },
    obtenerAvance: async (id) => avance.nullable().parse(await base.getFirstAsync("SELECT * FROM avances WHERE libroId = ?", id)),
    obtenerPreferencias: async () => filaPreferencias.parse(await base.getFirstAsync("SELECT direccion, tema, vozId FROM preferencias WHERE id = ?", 1)),
    async guardarDireccion(valor) {
      await base.runAsync("UPDATE preferencias SET direccion = ? WHERE id = ?", direccionServidor.parse(valor), 1);
    },
    async guardarTema(valor) {
      await base.runAsync("UPDATE preferencias SET tema = ? WHERE id = ?", preferenciaTema.parse(valor), 1);
    },
    async guardarVoz(valor) {
      await base.runAsync("UPDATE preferencias SET vozId = ? WHERE id = ?", identificador.nullable().parse(valor), 1);
    },
    async obtenerVelocidad() {
      const fila = filaVelocidad.parse(await base.getFirstAsync("SELECT velocidad FROM preferencias WHERE id = ?", 1));
      return fila.velocidad;
    },
    async guardarVelocidad(velocidad) {
      await base.runAsync("UPDATE preferencias SET velocidad = ? WHERE id = ?", velocidadReproduccion.parse(velocidad), 1);
    },
  };
}

export async function abrirDatos() {
  const base = await openDatabaseAsync("lector.sqlite");
  try {
    await migrar(base);
    return { ...crearRepositorioSqlite(base), ...crearRepositorioInicioSqlite(base), ...crearRepositorioSonidoSqlite(base), ...crearRepositorioMusicaSqlite(base) };
  } catch (error) {
    await base.closeAsync();
    throw error;
  }
}
