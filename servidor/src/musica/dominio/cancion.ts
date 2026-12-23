export const MAXIMO_BYTES = 50 * 1024 * 1024;
export const MAXIMO_SEGUNDOS = 15 * 60;
export const MAXIMO_CARACTERES_NOMBRE = 80;
export const NOMBRE_POR_DEFECTO = "Canción";

export type FormatoAudio = "wav" | "mp3" | "m4a" | "ogg";

export type MotivoFallo = "vacio" | "tipo" | "grande" | "larga" | "proceso" | "ocupado";

export class FalloMusica extends Error {
  readonly motivo: MotivoFallo;

  constructor(motivo: MotivoFallo) {
    super(motivo);
    this.motivo = motivo;
  }
}

function coincide(bytes: Uint8Array, desde: number, texto: string): boolean {
  if (bytes.length < desde + texto.length) return false;
  return Array.from(texto).every((letra, i) => bytes[desde + i] === letra.charCodeAt(0));
}

function esTramaMpeg(bytes: Uint8Array): boolean {
  const [primero = 0, segundo = 0] = bytes;
  const version = (segundo >> 3) & 0b11;
  const capa = (segundo >> 1) & 0b11;
  return primero === 0xff && (segundo & 0xe0) === 0xe0 && version !== 0b01 && capa !== 0b00;
}

export function detectarFormato(bytes: Uint8Array): FormatoAudio | undefined {
  if (coincide(bytes, 0, "RIFF") && coincide(bytes, 8, "WAVE")) return "wav";
  if (coincide(bytes, 0, "OggS")) return "ogg";
  if (coincide(bytes, 4, "ftyp")) return "m4a";
  if (coincide(bytes, 0, "ID3") || esTramaMpeg(bytes)) return "mp3";
  return undefined;
}

export function nombreMostrado(nombreArchivo: string): string {
  const sinRuta = nombreArchivo.split(/[\\/]/).at(-1) ?? "";
  const sinExtension = sinRuta.replace(/\.[^.]*$/, "");
  const limpio = sinExtension.replace(/\p{Cc}/gu, " ").trim();
  const recortado = Array.from(limpio).slice(0, MAXIMO_CARACTERES_NOMBRE).join("").trim();
  return recortado === "" ? NOMBRE_POR_DEFECTO : recortado;
}
