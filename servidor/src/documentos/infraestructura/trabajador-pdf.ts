import { parentPort, workerData } from "node:worker_threads";
import { z } from "zod";
import { PdfRechazado } from "../dominio/documento.ts";
import { extraerPdf } from "./extraer-pdf.ts";

const datos = z.instanceof(Uint8Array).parse(workerData);
try {
  parentPort?.postMessage({ texto: await extraerPdf(datos) });
} catch (error) {
  if (!(error instanceof PdfRechazado)) throw error;
  parentPort?.postMessage({ motivo: error.motivo });
}
