export const migracionesDeSonido = [
  {
    numero: 400,
    sql: "ALTER TABLE preferencias ADD COLUMN volumenLectura REAL NOT NULL DEFAULT 0.6 CHECK (volumenLectura >= 0 AND volumenLectura <= 1);",
  },
  {
    numero: 401,
    sql: "ALTER TABLE preferencias ADD COLUMN volumenFondo REAL NOT NULL DEFAULT 0.2 CHECK (volumenFondo >= 0 AND volumenFondo <= 1);",
  },
  {
    numero: 402,
    sql: `
      CREATE TABLE musica_libro (
        libroId TEXT PRIMARY KEY NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
        cancionId TEXT NOT NULL,
        nombre TEXT NOT NULL,
        duracion REAL NOT NULL,
        bytes INTEGER NOT NULL
      );
      CREATE INDEX musica_por_cancion ON musica_libro(cancionId);
    `,
  },
];
