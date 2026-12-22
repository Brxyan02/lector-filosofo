import { execFile } from "node:child_process";
import { linkSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { TrabajoNarracion } from "@lector/contratos";
import { frases, pausa, type MotorVoz } from "../dominio/narracion.ts";

const ejecutar = promisify(execFile);
const nombre = (numero: number) => `${String(numero).padStart(4, "0")}.wav`;

export function archivos(datos: string) {
  const carpeta = (libro: string) => join(datos, "libros", libro, "capitulos");
  const descarga = (libro: string, id: string) => join(carpeta(libro), `${id}.m4a`);

  function preparar(id: string, señal: AbortSignal) {
    const dir = join(datos, "narracion", id);
    const ffmpeg = (...args: string[]) =>
      ejecutar("ffmpeg", ["-nostdin", "-v", "error", "-y", ...args], { cwd: dir, signal: señal, timeout: 1800000 });

    async function unir(nombres: string[], salida: string, codec: string) {
      await writeFile(join(dir, "lista.ffconcat"), nombres.map(n => `file ${n}\n`).join(""));
      await ffmpeg("-f", "concat", "-i", "lista.ffconcat", "-c:a", codec, salida);
    }

    return {
      async parrafo(numero: number, texto: string, motor: ReturnType<MotorVoz>) {
        await mkdir(dir, { recursive: true });
        const partes = frases(texto);
        const archivos: string[] = [];
        let segundos = 0;
        for (const [i, parte] of partes.entries()) {
          señal.throwIfAborted();
          const archivo = partes.length === 1 ? nombre(numero) : `frase-${String(i)}.wav`;
          segundos += await motor.generar(parte, join(dir, archivo));
          archivos.push(archivo);
        }
        if (archivos.length > 1) {
          await unir(archivos, nombre(numero), "copy");
          for (const archivo of archivos) await rm(join(dir, archivo), { force: true });
        }
        return segundos;
      },
      async comprimir(total: number) {
        const lista: string[] = [];
        if (total > 1) {
          await ffmpeg("-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(pausa), "-c:a", "pcm_s16le", "pausa.wav");
        }
        for (let i = 1; i <= total; i++) {
          if (i > 1) lista.push("pausa.wav");
          lista.push(nombre(i));
        }
        await unir(lista, "capitulo.m4a", "aac");
      },
      publicar(libro: string, trabajo: TrabajoNarracion) {
        const archivo = descarga(libro, id);
        mkdirSync(carpeta(libro), { recursive: true });
        renameSync(join(dir, "capitulo.m4a"), archivo);
        const enlace = join(dir, "ultimo.m4a");
        rmSync(enlace, { force: true });
        linkSync(archivo, enlace);
        renameSync(enlace, join(carpeta(libro), `${trabajo.capituloId}-${trabajo.vozId}.m4a`));
        return statSync(archivo).size;
      },
    };
  }
  return { descarga, preparar };
}
