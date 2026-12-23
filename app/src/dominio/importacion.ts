import type { Libro } from "@lector/contratos";
import { z } from "zod";
import { ErrorApi, type ClienteApi } from "../api";

export const maximoBytesPdf = 50 * 1024 * 1024;
const tamanoPdf = z.number().int().min(5).max(maximoBytesPdf);
export const pdfSeleccionado = z.object({
  uri: z.string().regex(/^(?:content|file):\/\/./u),
  name: z.string().trim().min(1).max(255),
  mimeType: z.literal("application/pdf").optional(),
});

export function validarPdfSeleccionado(mimeType: unknown, bytes: unknown): void {
  if (mimeType !== undefined && mimeType !== "application/pdf") {
    throw new ErrorApi("tipo-no-admitido", "Selecciona un archivo PDF.");
  }
  if (tamanoPdf.safeParse(bytes).success) return;
  if (typeof bytes === "number" && bytes > maximoBytesPdf) {
    throw new ErrorApi("pdf-demasiado-grande", "El PDF supera los 50 MB. Selecciona uno más pequeño.");
  }
  if (bytes === 0) throw new ErrorApi("pdf-vacio", "El archivo está vacío. Selecciona otro PDF.");
  throw new ErrorApi("PDF_INVALIDO", "Selecciona un PDF válido de hasta 50 MB.");
}

const mensajes = new Map([
  ["PDF_INVALIDO", "No parece un PDF válido. Comprueba el archivo o selecciona otro."],
  ["tipo-no-admitido", "Selecciona un archivo en formato PDF."],
  ["pdf-vacio", "El archivo está vacío. Selecciona otro PDF."],
  ["pdf-demasiado-grande", "El PDF supera los 50 MB. Selecciona uno más pequeño."],
  ["nombre-invalido", "Acorta el nombre del archivo y vuelve a seleccionarlo."],
  ["subidas-ocupadas", "El PC está procesando otros archivos. Espera un momento e inténtalo de nuevo."],
  ["no-autorizado", "Vuelve a vincular el dispositivo en Ajustes."],
  ["NO_VINCULADO", "Vincula el dispositivo con tu PC en Ajustes."],
  ["RED_NO_DISPONIBLE", "Comprueba que el servidor esté encendido y conectado a la misma red, e inténtalo de nuevo."],
  ["red-no-permitida", "Conecta el teléfono y el PC a la misma red local e inténtalo de nuevo."],
  ["TIEMPO_AGOTADO", "El servidor tardó demasiado. Inténtalo de nuevo."],
  ["PROCESAMIENTO_PENDIENTE", "El PC sigue procesando el PDF. Vuelve a Biblioteca y actualiza la lista en unos minutos."],
  ["RESPUESTA_INVALIDA", "El servidor no respondió como se esperaba. Comprueba que la app y el servidor estén actualizados."],
  ["no-encontrado", "El elemento ya no está en el servidor. Vuelve a abrir la Biblioteca para actualizarla."],
  ["sin-audio", "El audio aún no está disponible. Espera a que termine la narración."],
  ["sin-voz", "Esa voz ya no está disponible. Actualiza la lista y elige otra."],
  ["foto-no-admitida", "Elige una imagen JPG, PNG o WebP."],
  ["foto-demasiado-grande", "La imagen supera los 15 MB. Elige una más pequeña."],
  ["AUDIO_INVALIDO", "Selecciona un audio válido de hasta 50 MB."],
  ["AUDIO_ILEGIBLE", "No se pudo leer el audio. Guarda una copia en Descargas del teléfono y vuelve a seleccionarla."],
  ["audio-no-admitido", "Selecciona un archivo de audio (WAV, MP3, M4A u OGG)."],
  ["audio-vacio", "El archivo está vacío. Selecciona otro audio."],
  ["audio-demasiado-grande", "El audio supera los 50 MB. Selecciona uno más pequeño."],
  ["ERROR_ESCRITURA", "No se pudo guardar el audio. Comprueba el espacio libre e inténtalo de nuevo."],
  ["PDF_ILEGIBLE", "No se pudo leer el archivo. Guarda una copia en Descargas del teléfono y vuelve a seleccionarla."],
]);

export function mensajeError(error: unknown, alternativo = "No se pudo completar la operación. Inténtalo de nuevo."): string {
  return error instanceof ErrorApi
    ? mensajes.get(error.codigo) ?? (error.estado === 413 ? mensajes.get("pdf-demasiado-grande") ?? alternativo : alternativo)
    : alternativo;
}

const motivosPdf = new Map([
  ["PDF sin texto seleccionable", "El PDF parece escaneado. Elige un PDF con texto seleccionable."],
  ["El PDF está dañado", "El PDF está dañado. Prueba con otra copia del archivo."],
  ["El PDF está cifrado", "El PDF está protegido. Selecciona una copia sin contraseña."],
  ["El PDF supera las 1000 páginas", "El PDF tiene más de 1000 páginas. Selecciona un documento más corto."],
  ["El PDF supera el límite de texto", "El PDF contiene demasiado texto. Selecciona un documento más corto."],
  ["El PDF supera el tiempo de procesamiento", "El PC no pudo procesar el PDF a tiempo. Prueba con un documento más corto."],
]);

export function motivoPdfRechazado(motivo: string | null): string {
  return (motivo === null ? undefined : motivosPdf.get(motivo))
    ?? "No se pudo preparar el texto. Prueba con otra copia o con un PDF con texto seleccionable.";
}

interface OpcionesSondeo {
  signal?: AbortSignal;
  intervaloMs?: number;
  limiteMs?: number;
}

function esperarIntervalo(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolver, rechazar) => {
    if (signal.aborted) {
      rechazar(errorCancelacion(signal));
      return;
    }
    const cancelar = () => {
      clearTimeout(temporizador);
      rechazar(errorCancelacion(signal));
    };
    const temporizador = setTimeout(() => {
      signal.removeEventListener("abort", cancelar);
      resolver();
    }, ms);
    signal.addEventListener("abort", cancelar, { once: true });
  });
}

function errorCancelacion(signal?: AbortSignal): Error {
  return signal?.reason instanceof Error ? signal.reason : new Error("Se canceló la espera.");
}

export async function esperarProcesamiento(
  api: Pick<ClienteApi, "obtenerLibro">, libroId: string,
  { signal, intervaloMs = 1_500, limiteMs = 180_000 }: OpcionesSondeo = {},
): Promise<Libro> {
  const control = new AbortController();
  const cancelar = () => { control.abort(); };
  const consultar = async () => {
    while (!control.signal.aborted) {
      const encontrado = await api.obtenerLibro(libroId, control.signal);
      if (encontrado.id !== libroId) throw new ErrorApi("RESPUESTA_INVALIDA", "El servidor devolvió otro libro.");
      if (encontrado.estado !== "procesando") return encontrado;
      await esperarIntervalo(intervaloMs, control.signal);
    }
    throw new ErrorApi("SOLICITUD_CANCELADA", "Se canceló la espera.");
  };
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let alAbortar: (() => void) | undefined;
  const limite = new Promise<never>((_, rechazar) => {
    alAbortar = () => { rechazar(errorCancelacion(signal)); cancelar(); };
    if (signal?.aborted) {
      alAbortar();
      return;
    }
    signal?.addEventListener("abort", alAbortar, { once: true });
    temporizador = setTimeout(() => {
      rechazar(new ErrorApi("PROCESAMIENTO_PENDIENTE", mensajes.get("PROCESAMIENTO_PENDIENTE") ?? "Consulta el libro en Biblioteca."));
      cancelar();
    }, limiteMs);
  });
  try {
    return await Promise.race([limite, consultar()]);
  } finally {
    clearTimeout(temporizador);
    if (alAbortar !== undefined) signal?.removeEventListener("abort", alAbortar);
  }
}

export type ResultadoImportacion = { tipo: "listo" } | { tipo: "rechazado"; mensaje: string };

export function resultadoImportacion(libro: Libro): ResultadoImportacion {
  if (libro.estado === "con-error") return { tipo: "rechazado", mensaje: motivoPdfRechazado(libro.motivoError) };
  return { tipo: "listo" };
}
