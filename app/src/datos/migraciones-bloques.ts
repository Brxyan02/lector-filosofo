export const migracionesDeBloques = [
  {
    numero: 300,
    sql: `
      CREATE TABLE bloques_descargados (
        bloqueId TEXT PRIMARY KEY NOT NULL,
        libroId TEXT NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
        capituloId TEXT NOT NULL,
        orden INTEGER NOT NULL,
        bytes INTEGER NOT NULL,
        estado TEXT NOT NULL,
        archivoLocal TEXT
      );
      CREATE INDEX bloques_por_libro ON bloques_descargados(libroId, orden);
    `,
  },
  {
    numero: 301,
    sql: `
      CREATE TABLE planes_lectura (
        libroId TEXT PRIMARY KEY NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
        plan TEXT NOT NULL,
        actualizado TEXT NOT NULL
      );
    `,
  },
];
