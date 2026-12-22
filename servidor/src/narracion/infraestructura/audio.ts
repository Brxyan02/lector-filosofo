import { execFile } from "node:child_process";
import { renameSync, rmSync, statSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { frases, pausa, type MotorVoz } from "../dominio/narracion.ts";

const ejecutar = promisify(execFile);
const nombre = (numero: number) => `${String(numero).padStart(4, "0")}.wav`;

export function archivos(datos: string) {
  const carpeta = (libro: string) => join(datos, "libros", libro, "bloques");
  const ruta = (libro: string, bloque: string) => join(carpeta(libro), `${bloque}.m4a`);
  const trabajo = (libro: string, bloque: string) => join(carpeta(libro), bloque);

  function tamano(libro: string, bloque: string) {
    try {
      return statSync(ruta(libro, bloque)).size || null;
    } catch {
      return null;
    }
  }

  function existeParrafo(libro: string, bloque: string, numero: number) {
    try {
      return statSync(join(trabajo(libro, bloque), nombre(numero))).size > 0;
    } catch {
      return false;
    }
  }

  function descartar(libro: string, bloque: string) {
    rmSync(ruta(libro, bloque), { force: true });
    rmSync(trabajo(libro, bloque), { recursive: true, force: true });
  }

  function preparar(libro: string, bloque: string, señal: AbortSignal) {
    const dir = trabajo(libro, bloque);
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
        const parciales: string[] = [];
        let segundos = 0;
        for (const [i, parte] of partes.entries()) {
          señal.throwIfAborted();
          const archivo = partes.length === 1 ? nombre(numero) : `frase-${String(i)}.wav`;
          segundos += await motor.generar(parte, join(dir, archivo));
          parciales.push(archivo);
        }
        if (parciales.length > 1) {
          await unir(parciales, nombre(numero), "copy");
          for (const archivo of parciales) await rm(join(dir, archivo), { force: true });
        }
        return segundos;
      },
      async comprimir(total: number) {
        await mkdir(dir, { recursive: true });
        const lista: string[] = [];
        if (total > 1) {
          await ffmpeg("-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(pausa), "-c:a", "pcm_s16le", "pausa.wav");
        }
        for (let i = 1; i <= total; i++) {
          if (i > 1) lista.push("pausa.wav");
          lista.push(nombre(i));
        }
        await unir(lista, "bloque.m4a", "aac");
      },
      publicar() {
        renameSync(join(dir, "bloque.m4a"), ruta(libro, bloque));
        rmSync(dir, { recursive: true, force: true });
        return statSync(ruta(libro, bloque)).size;
      },
    };
  }
  return { ruta, tamano, existeParrafo, descartar, preparar };
}
