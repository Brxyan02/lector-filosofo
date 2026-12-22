CREATE TABLE capitulos (
  id TEXT PRIMARY KEY,
  libro_id TEXT NOT NULL REFERENCES libros(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  titulo TEXT NOT NULL,
  incluido INTEGER NOT NULL CHECK (incluido IN (0, 1)),
  motivo_omitido TEXT,
  UNIQUE (libro_id, orden)
);

CREATE TABLE parrafos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  capitulo_id TEXT NOT NULL REFERENCES capitulos(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  texto TEXT NOT NULL,
  UNIQUE (capitulo_id, orden)
);
