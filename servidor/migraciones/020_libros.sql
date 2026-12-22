CREATE TABLE libros (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('procesando', 'por-revisar', 'listo', 'con-error')),
  motivo_error TEXT,
  paginas INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL
);
