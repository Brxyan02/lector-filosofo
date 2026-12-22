import { randomUUID } from "node:crypto";
import { listaVoces, solicitudNarracion, trabajoNarracion, voz } from "@lector/contratos";
import { z } from "zod";
import { ErrorDeNegocio, type BaseDeDatos } from "../../nucleo/index.ts";
import { sumarPausas } from "../dominio/narracion.ts";

const identificador = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
const solicitud = solicitudNarracion.extend({ vozId: identificador, capituloId: identificador });
const configurada = voz.extend({
  id: identificador,
  temperatura: z.number().positive(),
  top_p: z.number().positive().max(1),
  top_k: z.number().int().positive(),
});

export function trabajos(base: BaseDeDatos) {
  function buscarVoz(id: string) {
    const fila = base.prepare("SELECT * FROM voces WHERE id=?").get(id);
    if (!fila) throw new ErrorDeNegocio(404, "sin-voz", "Voz no encontrada");
    return configurada.parse(fila);
  }

  function capitulo(id: string) {
    const fila = base.prepare("SELECT libro_id, incluido FROM capitulos WHERE id=?").get(id);
    if (!fila) throw new ErrorDeNegocio(404, "sin-capitulo", "Capítulo no encontrado");
    if (!fila.incluido) throw new ErrorDeNegocio(409, "omitido", "Capítulo omitido");
    const textos = base.prepare("SELECT texto FROM parrafos WHERE capitulo_id=? ORDER BY orden").all(id);
    if (!textos.length) throw new ErrorDeNegocio(409, "sin-texto", "Capítulo sin texto");
    return textos.map(f => z.string().min(1).parse(f.texto));
  }

  function consultar(id: string) {
    const fila = base.prepare(`SELECT t.id, capitulo_id AS capituloId, voz_id AS vozId, estado,
      total AS parrafosTotales, motivo AS motivoFallo, bytes, libro_id
      FROM trabajos_narracion t JOIN capitulos c ON c.id=t.capitulo_id WHERE t.id=?`).get(id);
    if (!fila) throw new ErrorDeNegocio(404, "sin-trabajo", "Trabajo no encontrado");
    const segundos = base.prepare("SELECT segundos FROM parrafos_narrados WHERE trabajo_id=? ORDER BY numero")
      .all(id).map(f => Number(f.segundos));
    const audio = fila.bytes ? { bytes: fila.bytes, ...sumarPausas(segundos) } : null;
    const trabajo = trabajoNarracion.parse({ ...fila, audio, parrafosHechos: segundos.length });
    solicitud.parse(trabajo);
    return { trabajo, libroId: identificador.parse(fila.libro_id) };
  }

  return {
    consultar, capitulo, buscarVoz,
    voces: () => listaVoces.parse(base.prepare("SELECT id,nombre,idioma FROM voces ORDER BY nombre").all()),
    crear(cuerpo: unknown) {
      const { capituloId, vozId } = solicitud.parse(cuerpo);
      buscarVoz(vozId);
      const total = capitulo(capituloId).length;
      const id = randomUUID();
      base.prepare("INSERT INTO trabajos_narracion(id,capitulo_id,voz_id,total) VALUES (?,?,?,?)")
        .run(id, capituloId, vozId, total);
      return consultar(id).trabajo;
    },
    reanudar() {
      base.exec("UPDATE trabajos_narracion SET estado='en-cola' WHERE estado='en-curso'");
    },
    siguiente() {
      const fila = base.prepare(`UPDATE trabajos_narracion SET estado='en-curso', actualizado=CURRENT_TIMESTAMP
        WHERE turno=(SELECT turno FROM trabajos_narracion WHERE estado='en-cola' ORDER BY turno LIMIT 1)
        RETURNING id`).get();
      return fila && z.uuid().parse(fila.id);
    },
    guardar(id: string, numero: number, segundos: number) {
      base.prepare("INSERT INTO parrafos_narrados VALUES (?,?,?)").run(id, numero, segundos);
    },
    finalizar(id: string, estado: "cancelado" | "fallido" | "terminado", motivo: string | null, bytes: number | null) {
      return base.prepare(`UPDATE trabajos_narracion SET estado=?, motivo=?, bytes=?, actualizado=CURRENT_TIMESTAMP
        WHERE id=? AND estado IN ('en-cola','en-curso')`).run(estado, motivo, bytes, id).changes;
    },
  };
}
