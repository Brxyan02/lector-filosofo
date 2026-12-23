import { cancion, type Cancion } from "@lector/contratos";
import { z } from "zod";
import { ErrorApi, type EscribirBloqueAudio, type TramoAudio } from "../api";
import { mensajeError } from "./importacion";
import { identificador } from "./validacion";

export const maximoBytesAudio = 50 * 1024 * 1024;

export const audioSeleccionado = z.object({
  uri: z.string().regex(/^(?:content|file):\/\/./u),
  name: z.string().trim().min(1).max(255),
  mimeType: z.string().optional(),
  size: z.number().int().nonnegative().optional(),
});

export function validarAudioSeleccionado(mimeType: unknown, bytes: unknown): void {
  if (typeof mimeType === "string" && !mimeType.startsWith("audio/") && mimeType !== "application/ogg" && mimeType !== "application/octet-stream") {
    throw new ErrorApi("audio-no-admitido", "Selecciona un archivo de audio.");
  }
  if (typeof bytes === "number" && bytes > maximoBytesAudio) {
    throw new ErrorApi("audio-demasiado-grande", "El audio supera los 50 MB. Selecciona uno más pequeño.");
  }
  if (typeof bytes === "number" && bytes > 0) return;
  if (bytes === 0) throw new ErrorApi("audio-vacio", "El archivo está vacío. Selecciona otro audio.");
  throw new ErrorApi("AUDIO_INVALIDO", "Selecciona un audio válido de hasta 50 MB.");
}

export function mensajeDeMusica(error: unknown, alternativo: string): string {
  if (error instanceof ErrorApi && error.estado !== undefined && error.estado >= 400 && error.estado < 500
    && error.codigo !== "NO_VINCULADO" && error.estado !== 401) return error.message;
  return mensajeError(error, alternativo);
}

export const cancionElegida = cancion;

export interface RepositorioMusica {
  obtenerEleccion(libroId: string): Promise<Cancion | null>;
  elegirCancion(libroId: string, cancion: Cancion | null): Promise<void>;
  borrarEleccionDeLibro(libroId: string): Promise<void>;
  borrarEleccionesDeCancion(cancionId: string): Promise<void>;
  contarUsos(cancionId: string): Promise<number>;
}

export interface ArchivoTemporalCancion {
  escribir: EscribirBloqueAudio;
  cerrar(): void;
  tamano(): number;
  publicar(): Promise<string>;
}

export interface ArchivosCanciones {
  crearTemporal(cancionId: string, reanudar: boolean): ArchivoTemporalCancion;
  tamanoParcial(cancionId: string): number;
  tamano(cancionId: string): number;
  uri(cancionId: string): string;
  borrar(cancionId: string): void;
}

export interface OrigenDeCanciones {
  descargarCancionEn(
    cancionId: string, escribir: EscribirBloqueAudio, opciones: { desde: number; bytesEsperados: number },
  ): Promise<TramoAudio>;
  borrarCancion(cancionId: string): Promise<void>;
}

export interface ResultadoDeMusica {
  uri: string | null;
  aviso: string | null;
}

const avisoSinMusica = "No se pudo preparar la música de fondo. Se escucha solo la voz.";

export function crearGestorDeCanciones(opciones: { api: Pick<OrigenDeCanciones, "descargarCancionEn"> | null; archivos: ArchivosCanciones }) {
  const { api, archivos } = opciones;
  const enCurso = new Map<string, Promise<string>>();

  function uriLocal(valor: Cancion): string | null {
    return archivos.tamano(valor.id) === valor.bytes ? archivos.uri(valor.id) : null;
  }

  async function descargar(valor: Cancion): Promise<string> {
    if (api === null) throw new ErrorApi("NO_VINCULADO", "Vincula el dispositivo para descargar la canción.");
    let desde = archivos.tamanoParcial(valor.id);
    if (desde >= valor.bytes) {
      archivos.borrar(valor.id);
      desde = 0;
    }
    const temporal = archivos.crearTemporal(valor.id, desde > 0);
    let esperada = desde;
    try {
      const tramo = await api.descargarCancionEn(valor.id, async (datos, posicion) => {
        if (posicion !== esperada || posicion + datos.byteLength > valor.bytes) {
          throw new ErrorApi("RESPUESTA_INVALIDA", "El tramo de audio no coincide con la descarga.");
        }
        await temporal.escribir(datos, posicion);
        esperada += datos.byteLength;
      }, { desde, bytesEsperados: valor.bytes });
      if (tramo.desde !== desde || tramo.bytesTotales !== valor.bytes) {
        throw new ErrorApi("RESPUESTA_INVALIDA", "El tamaño del audio no coincide con la descarga.");
      }
    } catch (error) {
      temporal.cerrar();
      if (error instanceof ErrorApi && error.codigo === "RESPUESTA_INVALIDA") archivos.borrar(valor.id);
      throw error;
    }
    temporal.cerrar();
    if (temporal.tamano() !== valor.bytes) {
      archivos.borrar(valor.id);
      throw new ErrorApi("RESPUESTA_INVALIDA", "El tamaño del archivo guardado no coincide.");
    }
    return temporal.publicar();
  }

  return {
    uriLocal,
    asegurar(valor: Cancion): Promise<string> {
      const datos = cancion.parse(valor);
      const local = uriLocal(datos);
      if (local !== null) return Promise.resolve(local);
      const previa = enCurso.get(datos.id);
      if (previa !== undefined) return previa;
      const nueva = descargar(datos).finally(() => { enCurso.delete(datos.id); });
      enCurso.set(datos.id, nueva);
      return nueva;
    },
    olvidar(cancionId: string) {
      archivos.borrar(identificador.parse(cancionId));
    },
  };
}

export type GestorDeCanciones = ReturnType<typeof crearGestorDeCanciones>;

export function crearServicioDeMusica(opciones: {
  repositorio: RepositorioMusica;
  gestor: GestorDeCanciones;
  api: Pick<OrigenDeCanciones, "borrarCancion"> | null;
}) {
  const { repositorio, gestor, api } = opciones;

  async function liberarSiHuerfana(cancionId: string) {
    if (await repositorio.contarUsos(cancionId) === 0) gestor.olvidar(cancionId);
  }

  async function preparar(valor: Cancion): Promise<ResultadoDeMusica> {
    try {
      return { uri: await gestor.asegurar(valor), aviso: null };
    } catch {
      return { uri: null, aviso: avisoSinMusica };
    }
  }

  return {
    async resolver(libroId: string): Promise<ResultadoDeMusica> {
      const elegida = await repositorio.obtenerEleccion(libroId);
      if (elegida === null) return { uri: null, aviso: null };
      const local = gestor.uriLocal(elegida);
      return local === null ? preparar(elegida) : { uri: local, aviso: null };
    },
    async elegir(libroId: string, valor: Cancion | null): Promise<ResultadoDeMusica> {
      const anterior = await repositorio.obtenerEleccion(libroId);
      const datos = valor === null ? null : cancion.parse(valor);
      await repositorio.elegirCancion(libroId, datos);
      if (anterior !== null && anterior.id !== datos?.id) await liberarSiHuerfana(anterior.id);
      return datos === null ? { uri: null, aviso: null } : preparar(datos);
    },
    async eliminarCancion(cancionId: string) {
      if (api === null) throw new ErrorApi("NO_VINCULADO", "Vincula el dispositivo para borrar canciones.", 401);
      await api.borrarCancion(cancionId);
      await repositorio.borrarEleccionesDeCancion(cancionId);
      gestor.olvidar(cancionId);
    },
    async olvidarLibro(libroId: string) {
      const anterior = await repositorio.obtenerEleccion(libroId);
      await repositorio.borrarEleccionDeLibro(libroId);
      if (anterior !== null) await liberarSiHuerfana(anterior.id);
    },
    elegida: (libroId: string) => repositorio.obtenerEleccion(libroId),
  };
}

export type ServicioDeMusica = ReturnType<typeof crearServicioDeMusica>;
