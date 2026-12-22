import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { GenerarPortada } from "./archivos-libro.ts";

const MAXIMO_TIEMPO_MS = 20_000;
const ANCHO_PORTADA = "480";
const ejecutar = promisify(execFile);

export const generarPortadaConPdftoppm: GenerarPortada = async (pdf, destinoSinExtension, signal) => {
  await ejecutar(
    "pdftoppm",
    ["-jpeg", "-f", "1", "-l", "1", "-scale-to", ANCHO_PORTADA, "-singlefile", pdf, destinoSinExtension],
    { timeout: MAXIMO_TIEMPO_MS, maxBuffer: 64 * 1024, signal, windowsHide: true },
  );
};
