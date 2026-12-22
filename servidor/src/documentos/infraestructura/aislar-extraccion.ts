import { Worker } from "node:worker_threads";
import { z } from "zod";
import { motivosPdf, PdfRechazado, type TextoCrudo } from "../dominio/documento.ts";

const MAXIMO_TIEMPO_MS = 60_000;
const MAXIMO_MEMORIA_MB = 256;
const resultadoExtraccion = z.union([
  z.object({ motivo: z.enum(motivosPdf) }),
  z.object({
    texto: z.object({
      titulo: z.string().optional(),
      paginas: z.number().int().positive(),
      lineas: z.array(z.object({ texto: z.string(), pagina: z.number().int().positive(), y: z.number(), tamano: z.number().positive() })),
    }),
  }),
]);

export async function extraerPdfAislado(datos: Uint8Array, signal: AbortSignal): Promise<TextoCrudo> {
  signal.throwIfAborted();
  const extractor = new Worker(new URL("./trabajador-pdf.ts", import.meta.url), {
    workerData: datos,
    resourceLimits: { maxOldGenerationSizeMb: MAXIMO_MEMORIA_MB },
  });
  let alarma: ReturnType<typeof setTimeout> | undefined;
  let alAbortar: (() => void) | undefined;
  try {
    const mensaje = await new Promise<unknown>((resolver, rechazar) => {
      alarma = setTimeout(() => {
        rechazar(new PdfRechazado(motivosPdf.tiempo));
      }, MAXIMO_TIEMPO_MS);
      alAbortar = () => {
        rechazar(new Error("Extracción interrumpida"));
      };
      signal.addEventListener("abort", alAbortar, { once: true });
      extractor.once("message", resolver);
      extractor.once("error", rechazar);
      extractor.once("exit", () => {
        rechazar(new PdfRechazado(motivosPdf.danado));
      });
    });
    const resultado = resultadoExtraccion.parse(mensaje);
    if ("motivo" in resultado) throw new PdfRechazado(resultado.motivo);
    return { ...resultado.texto, titulo: resultado.texto.titulo };
  } finally {
    clearTimeout(alarma);
    if (alAbortar !== undefined) signal.removeEventListener("abort", alAbortar);
    await extractor.terminate();
  }
}
