import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { LineaCruda } from "../dominio/documento.ts";

export function crearArchivosLibro(datos: string) {
  const carpeta = (id: string) => join(datos, "libros", id);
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
    async borrar(id: string): Promise<void> {
      await rm(carpeta(id), { recursive: true, force: true });
    },
  };
}
