import { ajustesLectura, planLectura, solicitudEscucha, type AjustesLectura, type PlanLectura } from "@lector/contratos";
import { z } from "zod";
import { ErrorDeNegocio, enTransaccion, type BaseDeDatos } from "../../nucleo/index.ts";
import {
  caracteresPorBloque, dividirEnBloques, duracionEstimada, elegirVentana, tiposLegibles, type UbicacionBloque,
} from "../dominio/lectura.ts";
import { sumarPausas } from "../dominio/narracion.ts";
import { identificador } from "./voces.ts";

const limiteDeBloque = z.coerce.number().int().min(200).max(20000).default(caracteresPorBloque)
  .parse(process.env.BLOQUE_CARACTERES === "" ? undefined : process.env.BLOQUE_CARACTERES);

const interruptor = z.number().transform(valor => valor === 1);
const filaAjustes = z.object({
  leerPrefacio: interruptor,
  leerPrologo: interruptor,
  leerIntroduccion: interruptor,
  leerNotas: interruptor,
  leerAgradecimientos: interruptor,
  leerOtros: interruptor,
  adelanto: z.number(),
}).pipe(ajustesLectura);

const filaBloque = z.object({
  id: z.string(),
  capituloId: z.string(),
  capituloOrden: z.number(),
  titulo: z.string(),
  tipo: z.string(),
  orden: z.number(),
  parrafoInicio: z.number(),
  parrafoFin: z.number(),
  caracteres: z.number(),
  estado: z.string(),
  motivo: z.string().nullable(),
  vozId: z.string().nullable(),
});

const filaEscucha = z.object({
  libroId: z.string(),
  capituloId: z.string(),
  parrafo: z.number(),
  vozId: z.string(),
  capituloOrden: z.number().nullable(),
});

const solicitud = solicitudEscucha.extend({ capituloId: identificador, vozId: identificador.optional() });

export function bloques(base: BaseDeDatos) {
  function ajustes(): AjustesLectura {
    return filaAjustes.parse(base.prepare(`SELECT leer_prefacio AS leerPrefacio, leer_prologo AS leerPrologo,
      leer_introduccion AS leerIntroduccion, leer_notas AS leerNotas, leer_agradecimientos AS leerAgradecimientos,
      leer_otros AS leerOtros, adelanto FROM ajustes_lectura WHERE id=1`).get());
  }

  function guardarAjustes(cuerpo: unknown) {
    const nuevos = ajustesLectura.parse(cuerpo);
    base.prepare(`UPDATE ajustes_lectura SET leer_prefacio=?, leer_prologo=?, leer_introduccion=?, leer_notas=?,
      leer_agradecimientos=?, leer_otros=?, adelanto=? WHERE id=1`).run(
      Number(nuevos.leerPrefacio), Number(nuevos.leerPrologo), Number(nuevos.leerIntroduccion),
      Number(nuevos.leerNotas), Number(nuevos.leerAgradecimientos), Number(nuevos.leerOtros), nuevos.adelanto,
    );
    return ajustes();
  }

  function asegurarBloques(libroId: string) {
    const pendientes = base.prepare(`SELECT c.id FROM capitulos c WHERE c.libro_id=?
      AND NOT EXISTS (SELECT 1 FROM bloques b WHERE b.capitulo_id=c.id) ORDER BY c.orden`).all(libroId);
    for (const { id } of pendientes) {
      const capituloId = identificador.parse(id);
      const parrafos = base.prepare(`SELECT orden, length(texto) AS caracteres FROM parrafos
        WHERE capitulo_id=? AND length(texto)>0 ORDER BY orden`).all(capituloId)
        .map(fila => z.object({ orden: z.number(), caracteres: z.number() }).parse(fila));
      enTransaccion(base, () => {
        for (const rango of dividirEnBloques(parrafos, limiteDeBloque)) {
          base.prepare(`INSERT OR IGNORE INTO bloques(id,capitulo_id,orden,parrafo_inicio,parrafo_fin,caracteres)
            VALUES (?,?,?,?,?,?)`).run(
            `${capituloId}-${String(rango.orden)}`, capituloId, rango.orden, rango.parrafoInicio,
            rango.parrafoFin, rango.caracteres,
          );
        }
      });
    }
  }

  function legibles(libroId: string, config: AjustesLectura) {
    const tipos = tiposLegibles(config);
    return base.prepare(`SELECT b.id, b.capitulo_id AS capituloId, c.orden AS capituloOrden, c.titulo, c.tipo,
      b.orden, b.parrafo_inicio AS parrafoInicio, b.parrafo_fin AS parrafoFin, b.caracteres, b.estado, b.motivo,
      b.voz_id AS vozId FROM bloques b JOIN capitulos c ON c.id=b.capitulo_id
      WHERE c.libro_id=? AND c.tipo IN (${tipos.map(() => "?").join(",")}) ORDER BY c.orden, b.orden`)
      .all(libroId, ...tipos).map(fila => filaBloque.parse(fila));
  }

  function libroExiste(libroId: string) {
    if (!base.prepare("SELECT 1 FROM libros WHERE id=?").get(libroId)) {
      throw new ErrorDeNegocio(404, "sin-libro", "Libro no encontrado");
    }
  }

  function activa() {
    const fila = base.prepare(`SELECT e.libro_id AS libroId, e.capitulo_id AS capituloId, e.parrafo, e.voz_id AS vozId,
      c.orden AS capituloOrden FROM escucha e LEFT JOIN capitulos c ON c.id=e.capitulo_id
      ORDER BY e.fecha DESC, e.rowid DESC LIMIT 1`).get();
    return fila && filaEscucha.parse(fila);
  }

  function vozDeEscucha(libroId: string) {
    const fila = base.prepare("SELECT voz_id FROM escucha WHERE libro_id=?").get(libroId);
    return fila && identificador.parse(fila.voz_id);
  }

  function reiniciarBloque(id: string) {
    base.prepare("DELETE FROM parrafos_bloque WHERE bloque_id=?").run(id);
    base.prepare("UPDATE bloques SET estado='pendiente', prioridad=NULL, motivo=NULL, voz_id=NULL WHERE id=?").run(id);
  }

  function plan(libroId: string, tamano: (bloqueId: string) => number | null, vozPorDefecto: string): PlanLectura {
    libroExiste(libroId);
    asegurarBloques(libroId);
    const secciones = new Map<string, { capituloId: string; titulo: string; tipo: string; orden: number; bloques: object[] }>();
    let estimado = 0;
    let listo = 0;
    for (const fila of legibles(libroId, ajustes())) {
      const segundos = fila.estado === "listo"
        ? base.prepare("SELECT segundos FROM parrafos_bloque WHERE bloque_id=? ORDER BY numero").all(fila.id)
          .map(f => Number(f.segundos))
        : [];
      const real = segundos.length ? sumarPausas(segundos) : undefined;
      const estimada = duracionEstimada(fila.caracteres);
      estimado += real?.duracionTotal ?? estimada;
      listo += real?.duracionTotal ?? 0;
      const seccion = secciones.get(fila.capituloId) ?? {
        capituloId: fila.capituloId, titulo: fila.titulo, tipo: fila.tipo, orden: fila.capituloOrden, bloques: [],
      };
      secciones.set(fila.capituloId, seccion);
      seccion.bloques.push({
        id: fila.id, capituloId: fila.capituloId, orden: fila.orden, parrafoInicio: fila.parrafoInicio,
        parrafoFin: fila.parrafoFin, caracteres: fila.caracteres, estado: fila.estado,
        duracionEstimada: estimada, duracion: real?.duracionTotal ?? null,
        duracionesParrafos: real?.duracionesParrafos ?? null,
        bytes: fila.estado === "listo" ? tamano(fila.id) : null, motivoFallo: fila.motivo,
      });
    }
    return planLectura.parse({
      libroId, vozId: vozDeEscucha(libroId) ?? vozPorDefecto, secciones: [...secciones.values()],
      duracionEstimadaTotal: estimado, duracionListaTotal: listo,
    });
  }

  return {
    ajustes, guardarAjustes, plan,
    registrarEscucha(libroId: string, cuerpo: unknown, fecha: string, vozPorDefecto: string, validarVoz: (id: string) => void) {
      const { capituloId, parrafo, vozId } = solicitud.parse(cuerpo);
      libroExiste(libroId);
      if (!base.prepare("SELECT 1 FROM capitulos WHERE id=? AND libro_id=?").get(capituloId, libroId)) {
        throw new ErrorDeNegocio(404, "sin-capitulo", "Capítulo no encontrado");
      }
      const voz = vozId ?? vozDeEscucha(libroId) ?? vozPorDefecto;
      validarVoz(voz);
      asegurarBloques(libroId);
      base.prepare("INSERT OR REPLACE INTO escucha(libro_id,capitulo_id,parrafo,voz_id,fecha) VALUES (?,?,?,?,?)")
        .run(libroId, capituloId, parrafo, voz, fecha);
    },
    reevaluar() {
      const escucha = activa();
      if (escucha) asegurarBloques(escucha.libroId);
      return enTransaccion(base, () => {
        const config = ajustes();
        const descartados: { libroId: string; bloqueId: string }[] = [];
        let ventana: string[] = [];
        if (escucha) {
          const filas = legibles(escucha.libroId, config);
          const ubicaciones: UbicacionBloque[] = filas;
          if (escucha.capituloOrden !== null) {
            ventana = elegirVentana(ubicaciones, {
              capituloId: escucha.capituloId, capituloOrden: escucha.capituloOrden, parrafo: escucha.parrafo,
            }, config.adelanto);
          }
          for (const fila of filas) {
            if (fila.estado === "listo" && fila.vozId !== null && fila.vozId !== escucha.vozId) {
              reiniciarBloque(fila.id);
              descartados.push({ libroId: escucha.libroId, bloqueId: fila.id });
            }
          }
        }
        const enVentana = new Set(ventana);
        for (const { id } of base.prepare("SELECT id FROM bloques WHERE estado IN ('en-cola','fallido')").all()) {
          if (!enVentana.has(String(id))) {
            base.prepare("UPDATE bloques SET estado='pendiente', prioridad=NULL, motivo=NULL WHERE id=?").run(String(id));
          }
        }
        for (const [posicion, id] of ventana.entries()) {
          base.prepare("UPDATE bloques SET estado='en-cola', prioridad=? WHERE id=? AND estado IN ('pendiente','en-cola')")
            .run(posicion, id);
        }
        return descartados;
      });
    },
    reanudar() {
      base.exec("UPDATE bloques SET estado='en-cola' WHERE estado='generando'");
    },
    siguiente() {
      const fila = base.prepare(`UPDATE bloques SET estado='generando', motivo=NULL
        WHERE id=(SELECT id FROM bloques WHERE estado='en-cola' ORDER BY prioridad, id LIMIT 1) RETURNING id`).get();
      return fila && identificador.parse(fila.id);
    },
    datosDeGeneracion(id: string) {
      const fila = base.prepare(`SELECT b.capitulo_id AS capituloId, c.libro_id AS libroId, b.parrafo_inicio AS inicio,
        b.parrafo_fin AS fin, b.voz_id AS vozAnterior FROM bloques b JOIN capitulos c ON c.id=b.capitulo_id
        WHERE b.id=?`).get(id);
      if (!fila) throw new ErrorDeNegocio(404, "sin-bloque", "Bloque no encontrado");
      const datos = z.object({
        capituloId: z.string(), libroId: identificador, inicio: z.number(), fin: z.number(), vozAnterior: z.string().nullable(),
      }).parse(fila);
      const vozId = vozDeEscucha(datos.libroId);
      if (!vozId) throw new ErrorDeNegocio(409, "sin-escucha", "El libro no está en escucha");
      const textos = base.prepare(`SELECT texto FROM parrafos WHERE capitulo_id=? AND orden BETWEEN ? AND ?
        AND length(texto)>0 ORDER BY orden`).all(datos.capituloId, datos.inicio, datos.fin)
        .map(f => z.string().min(1).parse(f.texto));
      if (!textos.length) throw new ErrorDeNegocio(409, "sin-texto", "Bloque sin texto");
      return { ...datos, vozId, textos };
    },
    fijarVoz(id: string, vozId: string) {
      base.prepare("UPDATE bloques SET voz_id=? WHERE id=?").run(vozId, id);
    },
    descartarProgreso(id: string) {
      base.prepare("DELETE FROM parrafos_bloque WHERE bloque_id=?").run(id);
    },
    segundosHechos(id: string) {
      return base.prepare("SELECT segundos FROM parrafos_bloque WHERE bloque_id=? ORDER BY numero").all(id)
        .map(f => Number(f.segundos));
    },
    recortarProgreso(id: string, hechos: number) {
      base.prepare("DELETE FROM parrafos_bloque WHERE bloque_id=? AND numero>?").run(id, hechos);
    },
    guardarParrafo(id: string, numero: number, segundos: number) {
      base.prepare("INSERT OR REPLACE INTO parrafos_bloque VALUES (?,?,?)").run(id, numero, segundos);
    },
    marcarListo(id: string) {
      return base.prepare("UPDATE bloques SET estado='listo', prioridad=NULL, motivo=NULL WHERE id=? AND estado='generando'")
        .run(id).changes;
    },
    marcarFallido(id: string, motivo: string) {
      return base.prepare("UPDATE bloques SET estado='fallido', prioridad=NULL, motivo=? WHERE id=? AND estado='generando'")
        .run(motivo, id).changes;
    },
    bloque(id: string) {
      const fila = base.prepare(`SELECT b.estado, c.libro_id AS libroId FROM bloques b
        JOIN capitulos c ON c.id=b.capitulo_id WHERE b.id=?`).get(id);
      if (!fila) throw new ErrorDeNegocio(404, "sin-bloque", "Bloque no encontrado");
      return z.object({ estado: z.string(), libroId: identificador }).parse(fila);
    },
  };
}
