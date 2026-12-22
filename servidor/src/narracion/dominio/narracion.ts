import type { Voz } from "@lector/contratos";

export const pausa = 0.8;
export const motivoMemoria = "Memoria insuficiente";
const limite = 600;

export interface VozConfigurada extends Voz {
  temperatura: number;
  top_p: number;
  top_k: number;
}

export type MotorVoz = (voz: VozConfigurada, señal: AbortSignal) => {
  generar(texto: string, salida: string): Promise<number>;
  cerrar?(): Promise<void>;
};

export class FalloNarracion extends Error {}

export function frases(texto: string): string[] {
  if (texto.length <= limite) return [texto];
  const partes: string[] = [];
  let actual = "";
  for (const { segment } of new Intl.Segmenter("es", { granularity: "sentence" }).segment(texto)) {
    let resto = segment.trim();
    if (actual && actual.length + resto.length + 1 > limite) {
      partes.push(actual);
      actual = "";
    }
    while (resto.length > limite) {
      const espacio = resto.lastIndexOf(" ", limite);
      const cortaPar = resto.codePointAt(limite - 1) ?? 0;
      const corte = espacio > 0 ? espacio : limite - Number(cortaPar > 0xffff);
      partes.push(resto.slice(0, corte));
      resto = resto.slice(corte).trimStart();
    }
    actual = `${actual} ${resto}`.trim();
  }
  if (actual) partes.push(actual);
  return partes;
}

export function sumarPausas(segundos: number[]) {
  const duracionesParrafos = segundos.map((s, i) => i === segundos.length - 1 ? s : s + pausa);
  const duracionTotal = duracionesParrafos.reduce((a, b) => a + b, 0);
  return { duracionesParrafos, duracionTotal };
}
