import { z } from "zod";

export const volumen = z.number().min(0).max(1);
export const ajustesDeSonido = z.object({ volumenLectura: volumen, volumenFondo: volumen });
export type AjustesDeSonido = z.infer<typeof ajustesDeSonido>;
export type ClaveDeVolumen = keyof AjustesDeSonido;

export const sonidoPorDefecto: AjustesDeSonido = { volumenLectura: 0.6, volumenFondo: 0.2 };
export const pasoDeVolumen = 0.05;

export interface RepositorioSonido {
  obtenerSonido(): Promise<AjustesDeSonido>;
  guardarSonido(ajustes: AjustesDeSonido): Promise<void>;
}

export function redondearVolumen(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.round(Math.min(1, Math.max(0, valor)) * 100) / 100;
}

export function porcentajeDeVolumen(valor: number): number {
  return Math.round(redondearVolumen(valor) * 100);
}

export function fraccionDesdePosicion(posicion: number, ancho: number): number {
  if (!Number.isFinite(posicion) || !Number.isFinite(ancho) || ancho <= 0) return 0;
  return Math.min(1, Math.max(0, posicion / ancho));
}

export function valorDesdeFraccion(fraccion: number): number {
  return redondearVolumen(fraccion);
}

export function ajustarVolumen(valor: number, direccion: -1 | 1): number {
  return redondearVolumen(valor + direccion * pasoDeVolumen);
}
