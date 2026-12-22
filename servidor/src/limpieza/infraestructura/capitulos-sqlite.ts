import { randomUUID } from "node:crypto";
import { listaCapitulos, type Capitulo } from "@lector/contratos";
import { enTransaccion, type BaseDeDatos } from "../../nucleo/index.ts";
import type { CapituloLimpio } from "../dominio/limpiar.ts";

export function guardarCapitulos(base: BaseDeDatos, libroId: string, capitulos: readonly CapituloLimpio[]): void {
  const insertarCapitulo = base.prepare(
    "INSERT INTO capitulos (id, libro_id, orden, titulo, tipo, incluido, motivo_omitido) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertarParrafo = base.prepare("INSERT INTO parrafos (capitulo_id, orden, texto) VALUES (?, ?, ?)");
  enTransaccion(base, () => {
    for (const [orden, capitulo] of capitulos.entries()) {
      const id = randomUUID();
      insertarCapitulo.run(id, libroId, orden, capitulo.titulo, capitulo.tipo, Number(capitulo.incluido), capitulo.motivoOmitido);
      for (const [ordenParrafo, parrafo] of capitulo.parrafos.entries()) insertarParrafo.run(id, ordenParrafo, parrafo);
    }
  });
}

export function listarCapitulos(base: BaseDeDatos, libroId: string): Capitulo[] {
  const filas = base.prepare(`
    SELECT c.id, c.orden, c.titulo, c.incluido, c.motivo_omitido AS motivoOmitido, p.texto
    FROM capitulos c LEFT JOIN parrafos p ON p.capitulo_id = c.id
    WHERE c.libro_id = ?
    ORDER BY c.orden, p.orden
  `).all(libroId);
  const capitulos = new Map<string, Capitulo>();
  for (const fila of filas) {
    const id = String(fila.id);
    let capitulo = capitulos.get(id);
    if (capitulo === undefined) {
      capitulo = {
        id,
        libroId,
        orden: Number(fila.orden),
        titulo: String(fila.titulo),
        incluido: fila.incluido === 1,
        motivoOmitido: fila.motivoOmitido === null ? null : String(fila.motivoOmitido),
        parrafos: [],
      };
      capitulos.set(id, capitulo);
    }
    if (typeof fila.texto === "string") capitulo.parrafos.push(fila.texto);
  }
  return listaCapitulos.parse([...capitulos.values()]);
}

export function actualizarInclusion(base: BaseDeDatos, id: string, incluido: boolean): boolean {
  const resultado = base.prepare(`
    UPDATE capitulos
    SET incluido = ?, motivo_omitido = CASE WHEN ? THEN NULL ELSE COALESCE(motivo_omitido, ?) END
    WHERE id = ?
  `).run(Number(incluido), Number(incluido), "Excluido en la revisión", id);
  return Number(resultado.changes) !== 0;
}
