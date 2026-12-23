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

const ANCHO_MINIMO_CONFIABLE = 40;
const FIN_DE_ORACION = /[.!?…][»”"'’)\]]*$/u;
const INICIO_DE_ORACION = /^[¿¡«"“'‘—–-]?\p{Lu}/u;
const MAXIMO_PARRAFO = 800;

export function anchoDelCuerpo(lineas: readonly LineaPreparada[]): number {
  const anchos = lineas.map(({ texto }) => texto.length).sort((primero, segundo) => primero - segundo);
  return anchos.at(Math.floor(anchos.length * 0.9)) ?? 0;
}

function terminaEnRenglonCorto(anterior: LineaPreparada, actual: LineaPreparada, ancho: number): boolean {
  return ancho >= ANCHO_MINIMO_CONFIABLE && anterior.texto.length < ancho * 0.7 &&
    FIN_DE_ORACION.test(anterior.texto) && INICIO_DE_ORACION.test(actual.texto);
}

const MAXIMO_ENCABEZADO = 40;
const MAXIMAS_PALABRAS_ENCABEZADO = 6;

function esEncabezadoCorto(linea: LineaPreparada, ancho: number): boolean {
  const texto = linea.texto.trim();
  const cortoParaElCuerpo = ancho < ANCHO_MINIMO_CONFIABLE || texto.length < ancho * 0.5;
  return cortoParaElCuerpo && !/[.…]{2,}/u.test(texto) && texto.length <= MAXIMO_ENCABEZADO && !/[.,;:!?…»”"')\]]$/u.test(texto) &&
    /^[\p{Lu}\p{Nd}¿¡«"“]/u.test(texto) && texto.split(/\s+/u).length <= MAXIMAS_PALABRAS_ENCABEZADO;
}

function empiezaParrafo(anterior: LineaPreparada, actual: LineaPreparada, interlineado: number, ancho: number): boolean {
  if (esEncabezadoCorto(anterior, ancho) && (actual.sangria >= anterior.sangria + 2 || INICIO_DE_ORACION.test(actual.texto.trim()) || /^[[…]/u.test(actual.texto.trim()))) return true;
  if (!/\.[»”"'’)\]]*$/u.test(anterior.texto)) return false;
  if (actual.sangria >= anterior.sangria + 2) return true;
  if (terminaEnRenglonCorto(anterior, actual, ancho)) return true;
  const alturaEstimada = Math.max(anterior.tamano, actual.tamano);
  return anterior.pagina === actual.pagina &&
    actual.y - anterior.y > Math.max(interlineado * 1.35, alturaEstimada * 1.6);
}

function partirParrafoLargo(parrafo: string): string[] {
  if (parrafo.length <= MAXIMO_PARRAFO) return [parrafo];
  const frases = parrafo.split(/(?<=[.!?…][»”"'’)\]]*)\s+(?=[¿¡«"“'‘—–-]?[\p{Lu}\p{Nd}])/u);
  const grupos: string[] = [];
  let actual = "";
  for (const frase of frases) {
    if (actual !== "" && actual.length + 1 + frase.length > MAXIMO_PARRAFO) {
      grupos.push(actual);
      actual = frase;
    } else {
      actual = actual === "" ? frase : `${actual} ${frase}`;
    }
  }
  if (actual !== "") grupos.push(actual);
  return grupos;
}

function limpiarMarcas(parrafo: string): string {
  return parrafo
    .replace(/\s*\[\d{1,3}\]/gu, "")
    .replace(/(?<=\p{L})\s+([.,;:!?»])(?!\.)/gu, "$1")
    .replace(/\s{2,}/gu, " ")
    .trim();
}

export function formarParrafos(lineas: readonly LineaPreparada[], interlineado: number, ancho = 0): string[] {
  const parrafos: string[] = [];
  let fragmentos: string[] = [];
  let anterior: LineaPreparada | undefined;
  for (const linea of lineas) {
    if (anterior !== undefined) {
      if (empiezaParrafo(anterior, linea, interlineado, ancho)) {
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
  return parrafos.map(limpiarMarcas).filter((parrafo) => parrafo !== "").flatMap(partirParrafoLargo);
}
