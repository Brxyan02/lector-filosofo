import type { SQLiteDatabase } from "expo-sqlite";
import { z } from "zod";
import { migracionesDeBloques } from "./migraciones-bloques";
import { migracionesDeSonido } from "./migraciones-sonido";

const migraciones = [
  {
    numero: 1,
    sql: `
      CREATE TABLE libros (
        id TEXT PRIMARY KEY NOT NULL,
        titulo TEXT NOT NULL,
        estado TEXT NOT NULL,
        motivoError TEXT,
        paginas INTEGER NOT NULL,
        creado TEXT NOT NULL
      );
      CREATE TABLE capitulos (
        id TEXT PRIMARY KEY NOT NULL,
        libroId TEXT NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
        orden INTEGER NOT NULL,
        titulo TEXT NOT NULL,
        incluido INTEGER NOT NULL,
        motivoOmitido TEXT,
        parrafos TEXT NOT NULL,
        estadoNarracion TEXT,
        UNIQUE (libroId, id)
      );
      CREATE INDEX capitulos_por_libro ON capitulos(libroId, orden);
      CREATE TABLE descargas (
        narracionId TEXT PRIMARY KEY NOT NULL,
        capituloId TEXT NOT NULL REFERENCES capitulos(id) ON DELETE CASCADE,
        archivoLocal TEXT,
        bytes INTEGER NOT NULL,
        estado TEXT NOT NULL,
        audio TEXT
      );
      CREATE INDEX descargas_por_capitulo ON descargas(capituloId);
      CREATE TABLE avances (
        libroId TEXT PRIMARY KEY NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
        capituloId TEXT NOT NULL,
        parrafo INTEGER NOT NULL,
        segundo REAL NOT NULL,
        fecha TEXT NOT NULL,
        FOREIGN KEY (libroId, capituloId) REFERENCES capitulos(libroId, id) ON DELETE CASCADE
      );
    `,
  },
  {
    numero: 2,
    sql: `
      CREATE TABLE preferencias (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        direccion TEXT,
        tema TEXT NOT NULL DEFAULT 'sistema',
        vozId TEXT
      );
      INSERT INTO preferencias (id) VALUES (1);
    `,
  },
  {
    numero: 3,
    sql: "ALTER TABLE capitulos ADD COLUMN trabajo TEXT;",
  },
  {
    numero: 100,
    sql: "ALTER TABLE preferencias ADD COLUMN velocidad REAL NOT NULL DEFAULT 1 CHECK (velocidad IN (0.75, 1, 1.25, 1.5, 2));",
  },
  ...migracionesDeBloques,
  {
    numero: 200,
    sql: `
      CREATE TABLE estado_libro (
        libroId TEXT PRIMARY KEY NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
        favorito INTEGER NOT NULL DEFAULT 0 CHECK (favorito IN (0, 1)),
        ultimaEscucha TEXT,
        progreso REAL NOT NULL DEFAULT 0 CHECK (progreso >= 0 AND progreso <= 1),
        terminado INTEGER NOT NULL DEFAULT 0 CHECK (terminado IN (0, 1))
      );
    `,
  },
  {
    numero: 201,
    sql: `
      CREATE TABLE perfil (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        nombre TEXT NOT NULL DEFAULT 'Lector',
        foto TEXT,
        segundosEscuchados REAL NOT NULL DEFAULT 0 CHECK (segundosEscuchados >= 0)
      );
      INSERT INTO perfil (id) VALUES (1);
    `,
  },
  ...migracionesDeSonido,
  {
    numero: 500,
    sql: `
      CREATE TABLE avances_nueva (
        libroId TEXT PRIMARY KEY NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
        capituloId TEXT NOT NULL,
        parrafo INTEGER NOT NULL,
        segundo REAL NOT NULL,
        fecha TEXT NOT NULL
      );
      INSERT INTO avances_nueva (libroId, capituloId, parrafo, segundo, fecha)
        SELECT libroId, capituloId, parrafo, segundo, fecha FROM avances;
      DROP TABLE avances;
      ALTER TABLE avances_nueva RENAME TO avances;
    `,
  },
];

const filasMigraciones = z.array(z.object({ numero: z.number().int().positive() }));

export async function migrar(base: SQLiteDatabase): Promise<void> {
  await base.execAsync("PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS migraciones (numero INTEGER PRIMARY KEY NOT NULL);");
  for (const { numero, sql } of migraciones) {
    await base.withExclusiveTransactionAsync(async (transaccion) => {
      const aplicadas = filasMigraciones.parse(await transaccion.getAllAsync("SELECT numero FROM migraciones ORDER BY numero"));
      if (!aplicadas.every((fila) => migraciones.some((migracion) => migracion.numero === fila.numero))) {
        throw new Error("La base de datos usa una versión incompatible.");
      }
      if (aplicadas.some((fila) => fila.numero === numero)) return;
      await transaccion.execAsync(sql);
      await transaccion.runAsync("INSERT INTO migraciones (numero) VALUES (?)", numero);
    });
  }
}
