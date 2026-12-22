import type { LineaPreparada } from "./lineas.ts";

export function interlineadoDelCuerpo(lineas: readonly LineaPreparada[], cuerpo: number): number {
  const distancias: number[] = [];
  let anterior: LineaPreparada | undefined;
  for (const linea of lineas) {
    if (anterior?.pagina === linea.pagina) {
      const distancia = linea.y - anterior.y;
      if (distancia >= cuerpo * 0.85 && distancia <= cuerpo * 1.7) distancias.push(distancia);
    }
    anterior = linea;
  }
  distancias.sort((primera, segunda) => primera - segunda);
  return distancias.at(Math.floor(distancias.length / 2)) ?? cuerpo * 1.25;
}

function empiezaParrafo(anterior: LineaPreparada, actual: LineaPreparada, interlineado: number): boolean {
  if (!/\.[»”"'’)\]]*$/u.test(anterior.texto)) return false;
  if (actual.sangria >= anterior.sangria + 2) return true;
  const alturaEstimada = Math.max(anterior.tamano, actual.tamano);
  return anterior.pagina === actual.pagina &&
    actual.y - anterior.y > Math.max(interlineado * 1.35, alturaEstimada * 1.6);
}

export function formarParrafos(lineas: readonly LineaPreparada[], interlineado: number): string[] {
  const parrafos: string[] = [];
  let fragmentos: string[] = [];
  let anterior: LineaPreparada | undefined;
  for (const linea of lineas) {
    if (anterior !== undefined) {
      if (empiezaParrafo(anterior, linea, interlineado)) {
        parrafos.push(fragmentos.join(""));
        fragmentos = [];
      } else if (/\p{L}[-‐\u00ad]$/u.test(anterior.texto) && /^\p{Ll}/u.test(linea.texto)) {
        const ultimo = fragmentos.pop() ?? "";
        fragmentos.push(ultimo.slice(0, -1));
      } else {
        fragmentos.push(" ");
      }
    }
    fragmentos.push(linea.texto);
    anterior = linea;
  }
  if (fragmentos.length > 0) parrafos.push(fragmentos.join(""));
  return parrafos;
}
