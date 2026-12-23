CREATE TABLE musica (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  duracion REAL NOT NULL CHECK (duracion > 0),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  creado TEXT NOT NULL
);
