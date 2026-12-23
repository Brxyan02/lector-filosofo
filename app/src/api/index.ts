import {
  ajustesLectura, cancion, errorApi, listaCanciones, libro, listaCapitulos, listaLibros, listaVoces, planLectura,
  respuestaVinculacion, solicitudEscucha, solicitudVinculacion,
  type AjustesLectura, type SolicitudEscucha, type SolicitudVinculacion,
} from "@lector/contratos";
import { z } from "zod";
import { credencialVinculacion, normalizarDireccion } from "../dominio/conexion";
import { enteroNoNegativo, identificador } from "../dominio/validacion";

const respuestaSalud = z.object({ estado: z.literal("activo") });
const respuestaVinculacionValidada = respuestaVinculacion.extend({ credencial: credencialVinculacion });
const nuevoPdf = z.object({
  nombre: z.string().trim().min(1).max(255).refine((valor) => !/[\uD800-\uDFFF]/u.test(valor)),
  datos: z.instanceof(ArrayBuffer).refine((datos) => {
    if (datos.byteLength < 5 || datos.byteLength > 50 * 1024 * 1024) return false;
    const inicio = new Uint8Array(datos, 0, 5);
    return [37, 80, 68, 70, 45].every((valor, indice) => inicio.at(indice) === valor);
  }),
});
const maximoBytesAudio = 50 * 1024 * 1024;
const nuevaCancion = z.object({
  nombre: z.string().trim().min(1).max(255).refine((valor) => !/[\uD800-\uDFFF\p{Cc}]/u.test(valor)),
  datos: z.instanceof(ArrayBuffer).refine((datos) => datos.byteLength > 0 && datos.byteLength <= maximoBytesAudio),
});
const opcionesAudio = z.object({ desde: enteroNoNegativo.default(0), bytesEsperados: z.number().int().positive().optional() });
const opcionesAudioEn = opcionesAudio.required({ bytesEsperados: true });
const tipoAudio = z.enum(["audio/mp4", "audio/x-m4a", "audio/m4a", "application/octet-stream"]);
const rangoAudio = z.object({ desde: enteroNoNegativo, hasta: enteroNoNegativo, total: z.number().int().positive() });
const tiempoSolicitud = z.number().int().positive().max(2_147_483_647);
const maximoJson = 16 * 1024 * 1024;
const maximoAudioEnMemoria = 64 * 1024 * 1024;
const maximoPortada = 5 * 1024 * 1024;
const inicioJpeg = [0xff, 0xd8, 0xff];

export class ErrorApi extends Error {
  constructor(public readonly codigo: string, mensaje: string, public readonly estado?: number) {
    super(mensaje);
    this.name = "ErrorApi";
  }
}

export interface OpcionesClienteApi {
  direccion: string;
  credencial?: string;
  transporte?: TransporteHttp;
  esperaMs?: number;
  esperaArchivosMs?: number;
  alNoVinculado?: () => void | Promise<void>;
}

export type TransporteHttp = (url: string, opciones: RequestInit) => Promise<Response>;

export interface OpcionesDescargaAudio {
  desde?: number;
  bytesEsperados?: number;
}

export interface TramoAudio {
  desde: number;
  bytesTotales: number;
}

export interface AudioDescargado extends TramoAudio {
  datos: ArrayBuffer;
}

export type EscribirBloqueAudio = (datos: Uint8Array, posicion: number) => void | Promise<void>;

function entrada<T>(esquema: z.ZodType<T>, valor: unknown): T {
  const resultado = esquema.safeParse(valor);
  if (!resultado.success) throw new ErrorApi("SOLICITUD_INVALIDA", "Revisa los datos antes de volver a intentarlo.");
  return resultado.data;
}

function respuestaInvalida(estado: number): ErrorApi {
  return new ErrorApi("RESPUESTA_INVALIDA", "El servidor devolvió una respuesta inesperada.", estado);
}

async function leerBloques(respuesta: Response, maximo: number, escribir: EscribirBloqueAudio): Promise<number> {
  const lector = respuesta.body?.getReader();
  if (lector === undefined) throw respuestaInvalida(respuesta.status);
  let leidos = 0;
  try {
    for (;;) {
      const bloque = await lector.read();
      if (bloque.done) return leidos;
      if (leidos + bloque.value.byteLength > maximo) throw respuestaInvalida(respuesta.status);
      await escribir(bloque.value, leidos);
      leidos += bloque.value.byteLength;
    }
  } catch (error) {
    void lector.cancel().catch(() => undefined);
    throw error;
  } finally {
    lector.releaseLock();
  }
}

async function leerJson(respuesta: Response, maximo = maximoJson): Promise<unknown> {
  try {
    const longitud = cabeceraEntera(respuesta.headers.get("Content-Length"));
    if (longitud !== null && longitud > maximo) throw respuestaInvalida(respuesta.status);
    const decodificador = new TextDecoder();
    let texto = "";
    await leerBloques(respuesta, maximo, (bloque) => {
      texto += decodificador.decode(bloque, { stream: true });
    });
    return JSON.parse(texto + decodificador.decode()) as unknown;
  } catch {
    throw respuestaInvalida(respuesta.status);
  }
}

function json<T>(esquema: z.ZodType<T>, estado?: number) {
  return async (respuesta: Response): Promise<T> => {
    if (estado !== undefined && respuesta.status !== estado) throw respuestaInvalida(respuesta.status);
    const resultado = esquema.safeParse(await leerJson(respuesta));
    if (!resultado.success) throw respuestaInvalida(respuesta.status);
    return resultado.data;
  };
}

function cabeceraEntera(valor: string | null): number | null {
  if (valor === null || !/^\d+$/.test(valor)) return null;
  const numero = enteroNoNegativo.safeParse(Number(valor));
  return numero.success ? numero.data : null;
}

function metadatosTramo(respuesta: Response, desde: number, bytesEsperados?: number) {
  const { status, headers } = respuesta;
  if ((status !== 200 && status !== 206) || !tipoAudio.safeParse(headers.get("Content-Type")?.split(";")[0]?.trim()).success) {
    throw respuestaInvalida(status);
  }
  const longitud = cabeceraEntera(headers.get("Content-Length"));
  const cabeceraRango = headers.get("Content-Range");
  let bytesTotales = longitud;
  let inicio = 0;
  if (status === 206) {
    const partes = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(cabeceraRango ?? "");
    const rango = rangoAudio.safeParse({ desde: Number(partes?.[1]), hasta: Number(partes?.[2]), total: Number(partes?.[3]) });
    if (!rango.success || rango.data.desde !== desde || rango.data.hasta !== rango.data.total - 1
      || longitud !== rango.data.total - rango.data.desde) throw respuestaInvalida(status);
    inicio = rango.data.desde;
    bytesTotales = rango.data.total;
  } else if (cabeceraRango !== null) {
    throw respuestaInvalida(status);
  }
  if (longitud === null || longitud === 0 || bytesTotales === null
    || (bytesEsperados !== undefined && bytesEsperados !== bytesTotales)) throw respuestaInvalida(status);
  return { longitud, desde: inicio, bytesTotales };
}

async function consumirTramo(respuesta: Response, tramo: ReturnType<typeof metadatosTramo>, escribir: EscribirBloqueAudio): Promise<void> {
  const leidos = await leerBloques(respuesta, tramo.longitud, async (bloque, posicion) => {
    try {
      await escribir(bloque, tramo.desde + posicion);
    } catch {
      throw new ErrorApi("ERROR_ESCRITURA", "No se pudo guardar el audio. Revisa el espacio libre e inténtalo de nuevo.");
    }
  });
  if (leidos !== tramo.longitud) throw respuestaInvalida(respuesta.status);
}

function cuerpoJson(method: string, valor: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(valor) };
}

export function crearClienteApi(opciones: OpcionesClienteApi) {
  const origen = normalizarDireccion(opciones.direccion);
  const transporte = opciones.transporte ?? fetch;
  const espera = entrada(tiempoSolicitud, opciones.esperaMs ?? 15_000);
  const esperaArchivos = entrada(tiempoSolicitud, opciones.esperaArchivosMs ?? opciones.esperaMs ?? 300_000);
  const credencial = opciones.credencial === undefined ? undefined : entrada(credencialVinculacion, opciones.credencial);

  async function enviar<T>(
    ruta: string, solicitud: RequestInit, leer: (respuesta: Response) => Promise<T>,
    { publica = false, archivo = false }: { publica?: boolean; archivo?: boolean } = {},
  ): Promise<T> {
    const cabeceras = new Headers(solicitud.headers);
    if (!publica) {
      if (!credencial) throw new ErrorApi("NO_VINCULADO", "Vincula el dispositivo en Ajustes.", 401);
      cabeceras.set("Authorization", `Bearer ${credencial}`);
    }
    const control = new AbortController();
    const signal = solicitud.signal;
    if (signal?.aborted) throw new ErrorApi("SOLICITUD_CANCELADA", "Se canceló la solicitud.");
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let cancelar: (() => void) | undefined;
    const limite = new Promise<never>((_, rechazar) => {
      cancelar = () => {
        rechazar(new ErrorApi("SOLICITUD_CANCELADA", "Se canceló la solicitud."));
        control.abort();
      };
      signal?.addEventListener("abort", cancelar, { once: true });
      temporizador = setTimeout(() => {
        rechazar(new ErrorApi("TIEMPO_AGOTADO", "El servidor tardó demasiado. Inténtalo de nuevo."));
        control.abort();
      }, archivo ? esperaArchivos : espera);
    });
    try {
      return await Promise.race([limite, (async () => {
        const respuesta = await transporte(origen + ruta, {
          ...solicitud, headers: cabeceras, signal: control.signal, redirect: "error",
        });
        if (respuesta.redirected) throw respuestaInvalida(respuesta.status);
        if (respuesta.ok) return leer(respuesta);
        const noVinculado = !publica && respuesta.status === 401;
        if (noVinculado) await Promise.resolve().then(opciones.alNoVinculado).catch(() => undefined);
        const error = errorApi.safeParse(await leerJson(respuesta, 16 * 1024).catch(() => undefined));
        if (error.success) throw new ErrorApi(error.data.codigo, error.data.mensaje, respuesta.status);
        if (noVinculado) throw new ErrorApi("NO_VINCULADO", "Vuelve a vincular el dispositivo en Ajustes.", 401);
        throw respuestaInvalida(respuesta.status);
      })()]);
    } catch (error) {
      control.abort();
      if (signal?.aborted) throw new ErrorApi("SOLICITUD_CANCELADA", "Se canceló la solicitud.");
      if (error instanceof ErrorApi) throw error;
      throw new ErrorApi("RED_NO_DISPONIBLE", "No se pudo conectar. Revisa la dirección y la red del servidor.");
    } finally {
      clearTimeout(temporizador);
      if (cancelar !== undefined) signal?.removeEventListener("abort", cancelar);
    }
  }

  const id = (valor: string) => entrada(identificador, valor);
  const aceptado = async (respuesta: Response) => {
    if (respuesta.status !== 202) throw respuestaInvalida(respuesta.status);
    await respuesta.body?.cancel().catch(() => undefined);
  };
  const vacio = (respuesta: Response) =>
    respuesta.status === 204 ? Promise.resolve() : Promise.reject(respuestaInvalida(respuesta.status));

  return {
    salud: () => enviar("/salud", {}, json(respuestaSalud), { publica: true }),
    vincular: async (solicitud: SolicitudVinculacion) => enviar("/vinculacion",
      cuerpoJson("POST", entrada(solicitudVinculacion, solicitud)), json(respuestaVinculacionValidada), { publica: true }),
    listarLibros: () => enviar("/libros", {}, json(listaLibros)),
    obtenerLibro: async (libroId: string, signal?: AbortSignal) => enviar(`/libros/${id(libroId)}`, { signal }, json(libro)),
    async crearLibro(nombre: string, datos: ArrayBuffer) {
      const pdf = nuevoPdf.safeParse({ nombre, datos });
      if (!pdf.success) throw new ErrorApi("PDF_INVALIDO", "Selecciona un PDF válido de hasta 50 MB.");
      return enviar("/libros", {
        method: "POST", body: pdf.data.datos,
        headers: { "Content-Type": "application/pdf", "X-Nombre-Archivo": encodeURIComponent(pdf.data.nombre) },
      }, json(libro, 202), { archivo: true });
    },
    borrarLibro: async (libroId: string) => enviar(`/libros/${id(libroId)}`, { method: "DELETE" }, vacio),
    listarCapitulos: async (libroId: string) => enviar(`/libros/${id(libroId)}/capitulos`, {}, json(listaCapitulos)),
    listarVoces: () => enviar("/voces", {}, json(listaVoces)),
    ajustes: () => enviar("/ajustes", {}, json(ajustesLectura)),
    guardarAjustes: async (ajustes: AjustesLectura) => {
      const validos = entrada(ajustesLectura, ajustes);
      return enviar("/ajustes", cuerpoJson("PUT", validos),
        async (respuesta) => respuesta.status === 204 ? validos : json(ajustesLectura)(respuesta));
    },
    descargarPortada: async (libroId: string) => enviar(`/libros/${id(libroId)}/portada`, {}, async (respuesta): Promise<Uint8Array> => {
      if (respuesta.headers.get("Content-Type")?.split(";")[0]?.trim() !== "image/jpeg") throw respuestaInvalida(respuesta.status);
      const longitud = cabeceraEntera(respuesta.headers.get("Content-Length"));
      if (longitud !== null && longitud > maximoPortada) throw respuestaInvalida(respuesta.status);
      const trozos: Uint8Array[] = [];
      const total = await leerBloques(respuesta, maximoPortada, (bloque) => { trozos.push(bloque.slice()); });
      const datos = new Uint8Array(total);
      let posicion = 0;
      for (const trozo of trozos) {
        datos.set(trozo, posicion);
        posicion += trozo.byteLength;
      }
      if (!inicioJpeg.every((valor, indice) => datos[indice] === valor)) throw respuestaInvalida(respuesta.status);
      return datos;
    }, { archivo: true }),
    async descargarAudio(narracionId: string, opcionesDescarga: OpcionesDescargaAudio = {}) {
      const { desde, bytesEsperados } = entrada(opcionesAudio, opcionesDescarga);
      const headers = desde === 0 ? undefined : { Range: `bytes=${desde.toString()}-` };
      return enviar(`/narraciones/${id(narracionId)}/audio`, { headers }, async (respuesta): Promise<AudioDescargado> => {
        const tramo = metadatosTramo(respuesta, desde, bytesEsperados);
        if (tramo.longitud > maximoAudioEnMemoria) throw new ErrorApi("AUDIO_DEMASIADO_GRANDE", "Descarga el audio directamente a un archivo.");
        const datos = new Uint8Array(tramo.longitud);
        await consumirTramo(respuesta, tramo, (bloque, posicion) => { datos.set(bloque, posicion - tramo.desde); });
        return { datos: datos.buffer, desde: tramo.desde, bytesTotales: tramo.bytesTotales };
      }, { archivo: true });
    },
    planLectura: async (libroId: string, signal?: AbortSignal) =>
      enviar(`/libros/${id(libroId)}/lectura`, { signal }, json(planLectura)),
    informarEscucha: async (libroId: string, solicitud: SolicitudEscucha) => enviar(`/libros/${id(libroId)}/escucha`,
      cuerpoJson("POST", entrada(solicitudEscucha, solicitud)), aceptado),
    async descargarBloqueEn(bloqueId: string, escribir: EscribirBloqueAudio, opcionesDescarga: OpcionesDescargaAudio & { bytesEsperados: number }) {
      const { desde, bytesEsperados } = entrada(opcionesAudioEn, opcionesDescarga);
      const headers = desde === 0 ? undefined : { Range: `bytes=${desde.toString()}-` };
      return enviar(`/bloques/${id(bloqueId)}/audio`, { headers }, async (respuesta): Promise<TramoAudio> => {
        const tramo = metadatosTramo(respuesta, desde, bytesEsperados);
        await consumirTramo(respuesta, tramo, escribir);
        return { desde: tramo.desde, bytesTotales: tramo.bytesTotales };
      }, { archivo: true });
    },
    listarCanciones: async () => (await enviar("/musica", {}, json(listaCanciones))).canciones,
    async subirCancion(nombre: string, datos: ArrayBuffer) {
      const audio = nuevaCancion.safeParse({ nombre, datos });
      if (!audio.success) throw new ErrorApi("AUDIO_INVALIDO", "Selecciona un audio válido de hasta 50 MB.");
      return enviar("/musica", {
        method: "POST", body: audio.data.datos,
        headers: { "Content-Type": "application/octet-stream", "X-Nombre-Archivo": encodeURIComponent(audio.data.nombre) },
      }, json(cancion, 201), { archivo: true });
    },
    borrarCancion: async (cancionId: string) => enviar(`/musica/${id(cancionId)}`, { method: "DELETE" }, vacio),
    async descargarCancionEn(cancionId: string, escribir: EscribirBloqueAudio, opcionesDescarga: OpcionesDescargaAudio & { bytesEsperados: number }) {
      const { desde, bytesEsperados } = entrada(opcionesAudioEn, opcionesDescarga);
      const headers = desde === 0 ? undefined : { Range: `bytes=${desde.toString()}-` };
      return enviar(`/musica/${id(cancionId)}/audio`, { headers }, async (respuesta): Promise<TramoAudio> => {
        const tramo = metadatosTramo(respuesta, desde, bytesEsperados);
        await consumirTramo(respuesta, tramo, escribir);
        return { desde: tramo.desde, bytesTotales: tramo.bytesTotales };
      }, { archivo: true });
    },
    async descargarAudioEn(narracionId: string, escribir: EscribirBloqueAudio, opcionesDescarga: OpcionesDescargaAudio & { bytesEsperados: number }) {
      const { desde, bytesEsperados } = entrada(opcionesAudioEn, opcionesDescarga);
      const headers = desde === 0 ? undefined : { Range: `bytes=${desde.toString()}-` };
      return enviar(`/narraciones/${id(narracionId)}/audio`, { headers }, async (respuesta): Promise<TramoAudio> => {
        const tramo = metadatosTramo(respuesta, desde, bytesEsperados);
        await consumirTramo(respuesta, tramo, escribir);
        return { desde: tramo.desde, bytesTotales: tramo.bytesTotales };
      }, { archivo: true });
    },
  };
}

export type ClienteApi = ReturnType<typeof crearClienteApi>;
