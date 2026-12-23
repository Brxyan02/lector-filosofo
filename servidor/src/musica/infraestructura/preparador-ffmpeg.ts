import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { Preparador } from "../aplicacion/musica.ts";
import { FalloMusica, MAXIMO_SEGUNDOS } from "../dominio/cancion.ts";

const ejecutar = promisify(execFile);
const FRECUENCIA = 44_100;
const SEGUNDOS_EMPALME = 2;
const TIEMPO_MAXIMO_MS = 300_000;
const SALIDA_TEXTO_MAXIMA = 1024 * 1024;
const SALIDA_INTERMEDIA_MAXIMA = 400 * 1024 * 1024;
const SALIDA_FINAL_MAXIMA = 50 * 1024 * 1024;
const BITRATE = "160k";

const sondeo = z.object({
  streams: z.array(z.object({ channels: z.number().int().positive() })).min(1),
  format: z.object({ duration: z.coerce.number().positive() }),
});

const RECORTE_SILENCIO = "silenceremove=start_periods=1:start_threshold=-50dB:detection=peak";
const FILTRO_LIMPIEZA = [
  RECORTE_SILENCIO,
  "areverse",
  RECORTE_SILENCIO,
  "areverse",
  "loudnorm=I=-16:TP=-1.5:LRA=11",
  `aresample=${String(FRECUENCIA)}`,
].join(",");

async function correr(programa: string, argumentos: string[]): Promise<string> {
  try {
    const { stdout } = await ejecutar(programa, argumentos, {
      timeout: TIEMPO_MAXIMO_MS,
      maxBuffer: SALIDA_TEXTO_MAXIMA,
      windowsHide: true,
    });
    return stdout;
  } catch {
    throw new FalloMusica("proceso");
  }
}

async function sondear(archivo: string) {
  const salida = await correr("ffprobe", [
    "-v", "error",
    "-select_streams", "a:0",
    "-show_entries", "stream=channels:format=duration",
    "-of", "json",
    "-i", archivo,
  ]);
  try {
    const { streams, format } = sondeo.parse(JSON.parse(salida));
    return { canales: Math.min(streams[0]?.channels ?? 1, 2), duracion: format.duration };
  } catch {
    throw new FalloMusica("proceso");
  }
}

export function filtroDeEmpalme(muestras: number, empalme: number): string {
  const final = String(muestras);
  const corte = String(empalme);
  const inicioCola = String(muestras - empalme);
  const fundido = `start_sample=0:nb_samples=${corte}:curve=qsin`;
  return [
    "[0:a]asplit=3[a][b][c]",
    `[a]atrim=end_sample=${corte},asetpts=PTS-STARTPTS,afade=t=in:${fundido}[cabeza]`,
    `[b]atrim=start_sample=${inicioCola}:end_sample=${final},asetpts=PTS-STARTPTS,afade=t=out:${fundido}[cola]`,
    "[cabeza][cola]amix=inputs=2:duration=longest:normalize=0[union]",
    `[c]atrim=start_sample=${corte}:end_sample=${inicioCola},asetpts=PTS-STARTPTS[centro]`,
    "[union][centro]concat=n=2:v=0:a=1[salida]",
  ].join(";");
}

async function prepararArchivos(carpeta: string, entrada: string, destino: string): Promise<void> {
  const original = await sondear(entrada);
  if (original.duracion > MAXIMO_SEGUNDOS) throw new FalloMusica("larga");

  const limpio = join(carpeta, "limpio.wav");
  await correr("ffmpeg", [
    "-nostdin", "-v", "error", "-y",
    "-i", entrada,
    "-vn",
    "-af", FILTRO_LIMPIEZA,
    "-ac", String(original.canales),
    "-ar", String(FRECUENCIA),
    "-c:a", "pcm_s16le",
    "-fs", String(SALIDA_INTERMEDIA_MAXIMA),
    limpio,
  ]);

  const recortado = await sondear(limpio);
  const muestras = Math.round(recortado.duracion * FRECUENCIA);
  const empalme = Math.min(SEGUNDOS_EMPALME * FRECUENCIA, Math.floor(muestras / 3));
  if (empalme < 1) throw new FalloMusica("proceso");

  await correr("ffmpeg", [
    "-nostdin", "-v", "error", "-y",
    "-i", limpio,
    "-filter_complex", filtroDeEmpalme(muestras, empalme),
    "-map", "[salida]",
    "-c:a", "aac",
    "-b:a", BITRATE,
    "-ar", String(FRECUENCIA),
    "-movflags", "+faststart",
    "-fs", String(SALIDA_FINAL_MAXIMA),
    "-f", "mp4",
    destino,
  ]);
}

export function crearPreparadorFfmpeg(carpetaMusica: string, rutaFinal: (id: string) => string): Preparador {
  return {
    async preparar(audio, id) {
      await mkdir(carpetaMusica, { recursive: true });
      const carpeta = await mkdtemp(join(carpetaMusica, ".trabajo-"));
      const parcial = `${rutaFinal(id)}.parcial`;
      try {
        const entrada = join(carpeta, "entrada");
        await writeFile(entrada, audio);
        await prepararArchivos(carpeta, entrada, parcial);
        const { size } = await stat(parcial);
        if (size === 0 || size > SALIDA_FINAL_MAXIMA) throw new FalloMusica("proceso");
        const { duracion } = await sondear(parcial);
        await rename(parcial, rutaFinal(id));
        return { duracion, bytes: size };
      } catch (error) {
        await rm(parcial, { force: true });
        throw error;
      } finally {
        await rm(carpeta, { recursive: true, force: true });
      }
    },
  };
}
