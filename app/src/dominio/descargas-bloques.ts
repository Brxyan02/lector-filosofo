import { estadoDescarga, type Bloque, type PlanLectura } from "@lector/contratos";
import { z } from "zod";
import { ErrorApi, type EscribirBloqueAudio, type TramoAudio } from "../api";
import { enteroNoNegativo, identificador } from "./validacion";

export const bloqueLocal = z.object({
  bloqueId: identificador,
  libroId: identificador,
  capituloId: identificador,
  orden: enteroNoNegativo,
  bytes: z.number().int().positive(),
  estado: estadoDescarga,
  archivoLocal: z.string().min(1).nullable(),
}).refine((valor) => valor.estado !== "guardada" || valor.archivoLocal !== null);
export type BloqueLocal = z.infer<typeof bloqueLocal>;

export interface RepositorioBloques {
  guardarBloque(bloque: BloqueLocal): Promise<void>;
  obtenerBloque(bloqueId: string): Promise<BloqueLocal | null>;
  listarBloques(libroId: string): Promise<BloqueLocal[]>;
  borrarBloque(bloqueId: string): Promise<void>;
  borrarBloquesDeLibro(libroId: string): Promise<void>;
  bytesDeBloques(): Promise<number>;
  guardarPlan(plan: PlanLectura): Promise<void>;
  obtenerPlan(libroId: string): Promise<PlanLectura | null>;
}

export interface ArchivoTemporalBloque {
  escribir: EscribirBloqueAudio;
  cerrar(): void;
  tamano(): number;
  publicar(): Promise<string>;
}

export interface ArchivosBloques {
  crearTemporal(bloqueId: string): ArchivoTemporalBloque;
  borrar(bloqueId: string): void;
  tamano(bloqueId: string): number;
}

export interface OrigenDeBloques {
  descargarBloqueEn(
    bloqueId: string, escribir: EscribirBloqueAudio, opciones: { desde: number; bytesEsperados: number },
  ): Promise<TramoAudio>;
}

export interface OpcionesGestorBloques {
  api: OrigenDeBloques | null;
  archivos: ArchivosBloques;
  repositorio: RepositorioBloques;
  reloj?: () => number;
  esperaReintentoMs?: number;
}

interface SolicitudDeBloques {
  libroId: string;
  bloques: readonly Bloque[];
}

export function bloquesDeVentana(plan: PlanLectura, bloqueActualId: string | null, ventana: number): Bloque[] {
  const todos = [...plan.secciones].sort((a, b) => a.orden - b.orden)
    .flatMap((seccion) => [...seccion.bloques].sort((a, b) => a.orden - b.orden));
  const indice = bloqueActualId === null ? 0 : Math.max(0, todos.findIndex((bloque) => bloque.id === bloqueActualId));
  return todos.slice(indice, indice + Math.max(1, ventana));
}

export function crearGestorDescargasBloques(opciones: OpcionesGestorBloques) {
  const { api, archivos, repositorio } = opciones;
  const reloj = opciones.reloj ?? Date.now;
  const esperaReintento = opciones.esperaReintentoMs ?? 15_000;
  const ultimosFallos = new Map<string, number>();
  const oyentes = new Set<() => void>();
  const enCurso = new Set<string>();
  let solicitud: SolicitudDeBloques | undefined;
  let masivo: SolicitudDeBloques | undefined;
  let masivoActivo = false;
  let bucle: Promise<void> | undefined;

  function avisar() {
    for (const oyente of oyentes) oyente();
  }

  async function guardado(bloqueId: string, bytes: number): Promise<BloqueLocal | null> {
    const fila = await repositorio.obtenerBloque(bloqueId);
    if (fila?.estado === "guardada" && fila.bytes === bytes && archivos.tamano(bloqueId) === bytes) return fila;
    return null;
  }

  async function descargarUno(libroId: string, bloque: Bloque) {
    const bytes = bloque.bytes;
    if (api === null || bloque.estado !== "listo" || bytes === null || enCurso.has(bloque.id)) return;
    if (await guardado(bloque.id, bytes) !== null) return;
    const ultimo = ultimosFallos.get(bloque.id);
    if (ultimo !== undefined && reloj() - ultimo < esperaReintento) return;
    const base = { bloqueId: bloque.id, libroId, capituloId: bloque.capituloId, orden: bloque.orden, bytes };
    enCurso.add(bloque.id);
    try {
      await repositorio.guardarBloque({ ...base, estado: "descargando", archivoLocal: null });
      archivos.borrar(bloque.id);
      const temporal = archivos.crearTemporal(bloque.id);
      let esperada = 0;
      try {
        const tramo = await api.descargarBloqueEn(bloque.id, async (datos, posicion) => {
          if (posicion !== esperada || posicion + datos.byteLength > bytes) {
            throw new ErrorApi("RESPUESTA_INVALIDA", "El tramo de audio no coincide con la descarga.");
          }
          await temporal.escribir(datos, posicion);
          esperada += datos.byteLength;
        }, { desde: 0, bytesEsperados: bytes });
        if (tramo.desde !== 0 || tramo.bytesTotales !== bytes) {
          throw new ErrorApi("RESPUESTA_INVALIDA", "El tamaño del audio no coincide con la descarga.");
        }
      } finally {
        temporal.cerrar();
      }
      if (temporal.tamano() !== bytes) throw new ErrorApi("RESPUESTA_INVALIDA", "El tamaño del archivo guardado no coincide.");
      const archivoLocal = await temporal.publicar();
      await repositorio.guardarBloque({ ...base, estado: "guardada", archivoLocal });
      ultimosFallos.delete(bloque.id);
    } catch {
      ultimosFallos.set(bloque.id, reloj());
      try {
        archivos.borrar(bloque.id);
      } finally {
        await repositorio.guardarBloque({ ...base, estado: "fallida", archivoLocal: null }).catch(() => undefined);
      }
    } finally {
      enCurso.delete(bloque.id);
      avisar();
    }
  }

  const hayOtraSolicitud = () => solicitud !== undefined;

  async function procesar() {
    while (hayOtraSolicitud() || masivo !== undefined) {
      const actual = solicitud;
      if (actual !== undefined) {
        solicitud = undefined;
        for (const bloque of actual.bloques) {
          if (hayOtraSolicitud()) break;
          await descargarUno(actual.libroId, bloque);
        }
        continue;
      }
      const todos = masivo;
      masivo = undefined;
      if (todos === undefined) return;
      avisar();
      for (const [indice, bloque] of todos.bloques.entries()) {
        if (hayOtraSolicitud()) {
          masivo = { libroId: todos.libroId, bloques: todos.bloques.slice(indice) };
          break;
        }
        await descargarUno(todos.libroId, bloque);
      }
    }
    masivoActivo = false;
  }

  return {
    descargarTodo(libroId: string, bloques: readonly Bloque[]): Promise<void> {
      masivo = { libroId: identificador.parse(libroId), bloques: bloques.filter(({ estado }) => estado === "listo") };
      masivoActivo = true;
      bucle ??= procesar().finally(() => { bucle = undefined; avisar(); });
      return bucle;
    },
    descargandoTodo: () => masivoActivo,
    sincronizar(libroId: string, bloques: readonly Bloque[]): Promise<void> {
      solicitud = { libroId: identificador.parse(libroId), bloques };
      bucle ??= procesar().finally(() => { bucle = undefined; });
      return bucle;
    },
    async uriLocal(bloqueId: string): Promise<string | null> {
      const fila = await repositorio.obtenerBloque(bloqueId);
      if (fila?.estado !== "guardada" || fila.archivoLocal === null) return null;
      return archivos.tamano(bloqueId) === fila.bytes ? fila.archivoLocal : null;
    },
    estaDescargando: (bloqueId: string) => enCurso.has(bloqueId),
    suscribir(avisarCambio: () => void) {
      oyentes.add(avisarCambio);
      return () => { oyentes.delete(avisarCambio); };
    },
    async reconciliar(libroId: string) {
      for (const fila of await repositorio.listarBloques(libroId)) {
        if (enCurso.has(fila.bloqueId)) continue;
        const completa = fila.estado === "guardada" && archivos.tamano(fila.bloqueId) === fila.bytes;
        if (completa) continue;
        archivos.borrar(fila.bloqueId);
        await repositorio.guardarBloque({ ...fila, estado: "fallida", archivoLocal: null });
      }
    },
    async borrarDeLibro(libroId: string) {
      const id = identificador.parse(libroId);
      for (const fila of await repositorio.listarBloques(id)) archivos.borrar(fila.bloqueId);
      await repositorio.borrarBloquesDeLibro(id);
      avisar();
    },
    bytesDescargados: () => repositorio.bytesDeBloques(),
  };
}

export type GestorDescargasBloques = ReturnType<typeof crearGestorDescargasBloques>;
