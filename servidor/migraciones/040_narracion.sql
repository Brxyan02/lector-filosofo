CREATE TABLE voces (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  idioma TEXT NOT NULL,
  temperatura REAL NOT NULL DEFAULT 1,
  top_p REAL NOT NULL DEFAULT 0.95,
  top_k INTEGER NOT NULL DEFAULT 50
);

INSERT INTO voces (id, nombre, idioma) VALUES ('narrador-diario', 'Narrador diario', 'es');

CREATE TABLE trabajos_narracion (
  turno INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  capitulo_id TEXT NOT NULL REFERENCES capitulos(id) ON DELETE CASCADE,
  voz_id TEXT NOT NULL REFERENCES voces(id),
  estado TEXT NOT NULL DEFAULT 'en-cola' CHECK (estado IN ('en-cola','en-curso','terminado','fallido','cancelado')),
  total INTEGER NOT NULL CHECK (total > 0),
  motivo TEXT,
  bytes INTEGER,
  creado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX cola_narracion ON trabajos_narracion (estado, turno);
CREATE INDEX trabajos_capitulo ON trabajos_narracion (capitulo_id);

CREATE TABLE parrafos_narrados (
  trabajo_id TEXT NOT NULL REFERENCES trabajos_narracion(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL,
  segundos REAL NOT NULL CHECK (segundos > 0),
  PRIMARY KEY (trabajo_id, numero)
);

CREATE VIEW tiempo_restante_narracion AS
SELECT t.id, 5 * AVG(p.segundos) * (t.total - COUNT(p.numero)) AS segundos_estimados
FROM trabajos_narracion t LEFT JOIN parrafos_narrados p ON p.trabajo_id=t.id
WHERE t.estado='en-curso'
GROUP BY t.id;
