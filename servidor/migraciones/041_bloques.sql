CREATE TABLE ajustes_lectura (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  leer_prefacio INTEGER NOT NULL DEFAULT 0 CHECK (leer_prefacio IN (0, 1)),
  leer_prologo INTEGER NOT NULL DEFAULT 0 CHECK (leer_prologo IN (0, 1)),
  leer_introduccion INTEGER NOT NULL DEFAULT 0 CHECK (leer_introduccion IN (0, 1)),
  leer_notas INTEGER NOT NULL DEFAULT 0 CHECK (leer_notas IN (0, 1)),
  leer_agradecimientos INTEGER NOT NULL DEFAULT 0 CHECK (leer_agradecimientos IN (0, 1)),
  leer_otros INTEGER NOT NULL DEFAULT 0 CHECK (leer_otros IN (0, 1)),
  adelanto INTEGER NOT NULL DEFAULT 2 CHECK (adelanto BETWEEN 0 AND 10)
);

INSERT INTO ajustes_lectura (id) VALUES (1);

CREATE TABLE bloques (
  id TEXT PRIMARY KEY,
  capitulo_id TEXT NOT NULL REFERENCES capitulos(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  parrafo_inicio INTEGER NOT NULL,
  parrafo_fin INTEGER NOT NULL,
  caracteres INTEGER NOT NULL CHECK (caracteres > 0),
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en-cola', 'generando', 'listo', 'fallido')),
  prioridad INTEGER,
  motivo TEXT,
  voz_id TEXT,
  UNIQUE (capitulo_id, orden)
);

CREATE INDEX cola_bloques ON bloques (estado, prioridad);

CREATE TABLE parrafos_bloque (
  bloque_id TEXT NOT NULL REFERENCES bloques(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL,
  segundos REAL NOT NULL CHECK (segundos > 0),
  PRIMARY KEY (bloque_id, numero)
);

CREATE TABLE escucha (
  libro_id TEXT PRIMARY KEY REFERENCES libros(id) ON DELETE CASCADE,
  capitulo_id TEXT NOT NULL,
  parrafo INTEGER NOT NULL CHECK (parrafo >= 0),
  voz_id TEXT NOT NULL,
  fecha TEXT NOT NULL
);
