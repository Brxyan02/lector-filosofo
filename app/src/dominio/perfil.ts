import { z } from "zod";
import { ErrorApi } from "../api";

export const nombrePerfil = z.string().trim().min(1).max(40).regex(/^\P{Cc}+$/u);
export const NOMBRE_PERFIL_POR_DEFECTO = "Lector";

export interface Perfil {
  nombre: string;
  foto: string | null;
}

export interface Estadisticas {
  segundosEscuchados: number;
  librosTerminados: number;
  librosEnEscucha: number;
}

export interface RepositorioPerfil {
  obtenerPerfil(): Promise<Perfil>;
  guardarNombre(nombre: string): Promise<void>;
  guardarFoto(foto: string | null): Promise<void>;
  obtenerEstadisticas(): Promise<Estadisticas>;
  registrarTiempoEscuchado(segundos: number): Promise<void>;
}

export const maximoBytesFoto = 15 * 1024 * 1024;
const tiposFoto = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"]]);

export function extensionFoto(mimeType: unknown): string {
  const extension = typeof mimeType === "string" ? tiposFoto.get(mimeType) : undefined;
  if (extension === undefined) throw new ErrorApi("foto-no-admitida", "Elige una imagen JPG, PNG o WebP.");
  return extension;
}

export function validarFoto(mimeType: unknown, bytes: unknown): string {
  const extension = extensionFoto(mimeType);
  if (typeof bytes === "number" && bytes > maximoBytesFoto) {
    throw new ErrorApi("foto-demasiado-grande", "La imagen supera los 15 MB. Elige una más pequeña.");
  }
  return extension;
}

export function formatearTiempoEscuchado(segundos: number): string {
  const minutosTotales = Math.floor(Math.max(0, segundos) / 60);
  const horas = Math.floor(minutosTotales / 60);
  const minutos = minutosTotales % 60;
  if (horas === 0) return `${minutos.toString()} min`;
  return `${horas.toString()} h ${minutos.toString().padStart(2, "0")} min`;
}

export function inicialDelNombre(nombre: string): string {
  const primera = Array.from(nombre.trim()).at(0);
  return (primera ?? "L").toLocaleUpperCase("es");
}
