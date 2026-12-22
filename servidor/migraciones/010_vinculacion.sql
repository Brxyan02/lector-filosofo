CREATE TABLE vinculacion (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  huella BLOB,
  sal BLOB,
  caduca INTEGER,
  fallos INTEGER NOT NULL CHECK (fallos BETWEEN 0 AND 5),
  ultimo_fallo INTEGER,
  CHECK (
    (huella IS NULL AND sal IS NULL AND caduca IS NULL)
    OR (huella IS NOT NULL AND length(huella) = 32 AND sal IS NOT NULL AND length(sal) = 16 AND caduca IS NOT NULL)
  ),
  CHECK ((fallos = 0 AND ultimo_fallo IS NULL) OR (fallos > 0 AND ultimo_fallo IS NOT NULL))
) STRICT;

INSERT INTO vinculacion (id, fallos) VALUES (1, 0);

CREATE TABLE dispositivos_vinculados (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  huella BLOB NOT NULL UNIQUE CHECK (length(huella) = 32),
  vinculado TEXT NOT NULL
) STRICT;
