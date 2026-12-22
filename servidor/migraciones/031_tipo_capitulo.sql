ALTER TABLE capitulos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'contenido'
  CHECK (tipo IN ('contenido', 'prefacio', 'prologo', 'introduccion', 'nota', 'agradecimientos', 'otro'));
