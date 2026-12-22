import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LineaCruda } from "../dominio/documento.ts";

const MAXIMO_BYTES_PORTADA = 2 * 1024 * 1024;
const FIRMA_JPEG = Buffer.from([0xff, 0xd8, 0xff]);

export type GenerarPortada = (pdf: string, destinoSinExtension: string, signal: AbortSignal) => Promise<void>;

export function crearArchivosLibro(datos: string, generarPortada: GenerarPortada) {
  const carpeta = (id: string) => join(datos, "libros", id);
  const portada = (id: string) => join(carpeta(id), "portada.jpg");
  const original = (id: string) => join(carpeta(id), "original.pdf");
  return {
    async guardarOriginal(id: string, pdf: Uint8Array): Promise<void> {
      await mkdir(carpeta(id), { recursive: true, mode: 0o700 });
      await writeFile(original(id), pdf, { flag: "wx", mode: 0o600 });
    },
    async leerOriginal(id: string, signal: AbortSignal): Promise<Uint8Array> {
      const pdf = await readFile(original(id), { signal });
      return new Uint8Array(pdf.buffer, pdf.byteOffset, pdf.byteLength);
    },
    async guardarLineas(id: string, lineas: readonly LineaCruda[]): Promise<void> {
      await writeFile(join(carpeta(id), "lineas.json"), JSON.stringify(lineas), { mode: 0o600 });
    },
    async generarPortada(id: string, signal: AbortSignal): Promise<void> {
      try {
        await generarPortada(original(id), join(carpeta(id), "portada"), signal);
        const { size } = await stat(portada(id));
        if (size === 0 || size > MAXIMO_BYTES_PORTADA) throw new Error("Portada fuera de tamaño");
      } catch (error) {
        await rm(portada(id), { force: true });
        throw error;
      }
    },
    async leerPortada(id: string): Promise<Buffer | undefined> {
      try {
        const imagen = await readFile(portada(id));
        return imagen.subarray(0, FIRMA_JPEG.length).equals(FIRMA_JPEG) ? imagen : undefined;
      } catch {
        return undefined;
      }
    },
    async borrar(id: string): Promise<void> {
      await rm(carpeta(id), { recursive: true, force: true });
    },
  };
}
