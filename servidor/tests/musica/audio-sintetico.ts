import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const ejecutar = promisify(execFile);

export type Formato = "wav" | "mp3" | "m4a" | "ogg";

const CODECS: Record<Formato, string[]> = {
  wav: ["-c:a", "pcm_s16le"],
  mp3: ["-c:a", "libmp3lame"],
  m4a: ["-c:a", "aac", "-f", "mp4"],
  ogg: ["-c:a", "libvorbis"],
};

export async function audioSintetico(
  formato: Formato,
  fuente: string,
  frecuencia = 44_100,
): Promise<Buffer> {
  const carpeta = await mkdtemp(join(tmpdir(), "lector-audio-"));
  try {
    const salida = join(carpeta, `salida.${formato}`);
    await ejecutar("ffmpeg", [
      "-nostdin", "-v", "error", "-y",
      "-filter_complex", fuente,
      "-map", "[s]",
      "-ar", String(frecuencia),
      ...CODECS[formato],
      salida,
    ]);
    return await readFile(salida);
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}

export const tono = (segundos: number, hercios = 440): string =>
  `sine=frequency=${String(hercios)}:duration=${String(segundos)}:sample_rate=44100[s]`;

export const tonoConSilencios = (silencio: number, segundos: number): string =>
  [
    `anullsrc=r=44100:cl=mono,atrim=duration=${String(silencio)}[a]`,
    `sine=frequency=440:duration=${String(segundos)}:sample_rate=44100[b]`,
    `anullsrc=r=44100:cl=mono,atrim=duration=${String(silencio)}[c]`,
    "[a][b][c]concat=n=3:v=0:a=1[s]",
  ].join(";");

export const silencioLargo = (segundos: number): string =>
  `anullsrc=r=8000:cl=mono,atrim=duration=${String(segundos)}[s]`;

export async function decodificar(audio: Buffer): Promise<Float32Array> {
  const carpeta = await mkdtemp(join(tmpdir(), "lector-decodificar-"));
  try {
    const entrada = join(carpeta, "entrada.m4a");
    const crudo = join(carpeta, "salida.raw");
    await writeFile(entrada, audio);
    await ejecutar("ffmpeg", [
      "-nostdin", "-v", "error", "-y", "-i", entrada,
      "-ac", "1", "-ar", "44100", "-f", "f32le", crudo,
    ]);
    const bytes = await readFile(crudo);
    return new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}

export async function empalmarEnPcm(fuente: string, filtro: (muestras: number, empalme: number) => string, muestras: number, empalme: number): Promise<Float32Array> {
  const carpeta = await mkdtemp(join(tmpdir(), "lector-empalme-"));
  try {
    const salida = join(carpeta, "salida.raw");
    await ejecutar("ffmpeg", [
      "-nostdin", "-v", "error", "-y",
      "-f", "lavfi", "-i", fuente,
      "-filter_complex", filtro(muestras, empalme),
      "-map", "[salida]",
      "-f", "f32le", salida,
    ]);
    const bytes = await readFile(salida);
    return new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}
