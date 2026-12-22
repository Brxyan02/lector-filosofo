export interface LineaCruda {
  texto: string;
  pagina: number;
  y: number;
  tamano: number;
}

export interface LineaPreparada extends LineaCruda {
  sangria: number;
}

type Margen = "encabezado" | "pie";

interface Pagina {
  lineas: LineaPreparada[];
  inicio: number;
  fondo: number;
}

const PREFIJO_DE_PAGINA = /^p(?:ag|ág|agina|ágina)\.? /iu;
const ENLACE = /(?:\b[a-z][a-z0-9+.-]{0,15}:\/\/|\bwww\.)[^\s<>()]+/giu;
const PALABRA_CON_PUNTOS = /[a-z0-9.-]+/giu;
const TERMINACIONES = new Set(["com", "org", "net", "edu", "info", "es", "io", "ar", "mx", "co", "cl", "test"]);
const MARCA_CON_FOLIO = /[-–—]? ?(?:https?:\/\/|)(?:www\.|)\blectulandia(?:\.com|) [-–—:] p[aá]gina \p{Nd}+(?: [-–—](?= |$)|)/giu;

function esNumeroDePagina(texto: string): boolean {
  const folio = texto.replace(/^[-–—([] ?| ?[-–—)\]]$/gu, "").replace(PREFIJO_DE_PAGINA, "");
  return /^\p{Nd}+$/u.test(folio) || /^\p{Nd}+(?: de | \/ |\/)\p{Nd}+$/u.test(folio);
}

function preparar(linea: LineaCruda): LineaPreparada {
  const texto = linea.texto.replace(/\p{Cc}/gu, (caracter) => /\s/u.test(caracter) ? " " : "");
  return {
    ...linea,
    texto: texto.replace(/\s+/gu, " ").trim(),
    sangria: (/^[\p{Zs}\t]+/u.exec(linea.texto)?.[0] ?? "").replaceAll("\t", "    ").length,
  };
}

function separarPuntuacion(texto: string, puntuacion: string): [string, string] {
  let fin = texto.length;
  while (fin > 0 && puntuacion.includes(texto.charAt(fin - 1))) fin--;
  return [texto.slice(0, fin), texto.slice(fin)];
}

function quitarDominios(texto: string): string {
  const trozos: string[] = [];
  let desde = 0;
  for (const coincidencia of texto.matchAll(PALABRA_CON_PUNTOS)) {
    if (coincidencia.index < desde) continue;
    const palabra = coincidencia[0];
    const [dominio, puntos] = separarPuntuacion(palabra, ".");
    if (dominio.length > 253) continue;
    const segmentos = dominio.toLowerCase().split(".");
    if (segmentos.length < 2 || segmentos.includes("") || !TERMINACIONES.has(segmentos.at(-1) ?? "")) continue;
    trozos.push(texto.slice(desde, coincidencia.index));
    const fin = coincidencia.index + palabra.length;
    const ruta = texto.charAt(fin) === "/" ? /^\/[^\s<>()]*/u.exec(texto.slice(fin))?.[0] ?? "" : "";
    trozos.push(puntos + separarPuntuacion(ruta, ".!?,;:")[1]);
    desde = fin + ruta.length;
  }
  trozos.push(texto.slice(desde));
  return trozos.join("");
}

function quitarMarcas(texto: string): string {
  const sinMarca = texto.replace(MARCA_CON_FOLIO, " ");
  const sinEnlaces = sinMarca.replace(ENLACE, (enlace) => separarPuntuacion(enlace, ".!?,;:")[1]);
  const sinDominios = quitarDominios(sinEnlaces).replace(/\blectulandia\b/giu, "");
  if (sinDominios === texto) return texto;
  return sinDominios
    .replace(/^\s*[-–—:]\s*(?=p[aá]g(?:ina)?\.?\s+\p{Nd})/iu, "")
    .replace(/\s+([,.;!?])/gu, "$1")
    .replace(/\s+/gu, " ")
    .trim();
}

function agruparPaginas(lineas: readonly LineaCruda[]): Pagina[] {
  const grupos = new Map<number, LineaPreparada[]>();
  for (const cruda of lineas) {
    const linea = preparar(cruda);
    if (linea.texto === "") continue;
    const grupo = grupos.get(linea.pagina);
    if (grupo) grupo.push(linea);
    else grupos.set(linea.pagina, [linea]);
  }
  return [...grupos]
    .sort(([primera], [segunda]) => primera - segunda)
    .flatMap(([, grupo]) => {
      grupo.sort((primera, segunda) => primera.y - segunda.y);
      const inicio = grupo[0]?.y;
      const fondo = grupo.at(-1)?.y;
      return inicio === undefined || fondo === undefined ? [] : [{ lineas: grupo, inicio, fondo }];
    });
}

export function tamanoDelCuerpo(lineas: Iterable<LineaCruda>): number {
  const frecuencias = new Map<number, number>();
  let moda = 12;
  let maximo = 0;
  for (const linea of lineas) {
    if (esNumeroDePagina(linea.texto)) continue;
    const tamano = Math.max(1, Math.round(linea.tamano));
    const frecuencia = (frecuencias.get(tamano) ?? 0) + Math.min(linea.texto.length, 160);
    frecuencias.set(tamano, frecuencia);
    if (frecuencia > maximo) {
      maximo = frecuencia;
      moda = tamano;
    }
  }
  return moda;
}

function margenDe(linea: LineaPreparada, pagina: Pagina, cuerpo: number): Margen | undefined {
  if (linea.y <= Math.max(64, 5 * cuerpo)) return "encabezado";
  if (esFinalDePagina(linea, pagina, cuerpo)) return "pie";
  return undefined;
}

function esFinalDePagina(linea: LineaPreparada, pagina: Pagina, cuerpo: number): boolean {
  return linea.y >= Math.max(475, pagina.fondo * 0.86) && linea.y - pagina.inicio >= 8 * cuerpo;
}

function claveDeMargen(linea: LineaPreparada, pagina: Pagina, cuerpo: number): string | undefined {
  const margen = margenDe(linea, pagina, cuerpo);
  return margen === undefined ? undefined : `${margen}:${linea.texto.toLowerCase().replace(/\p{Nd}+/gu, "#")}`;
}

function contarMargenes(paginas: Pagina[], cuerpo: number): Map<string, number> {
  const frecuencias = new Map<string, number>();
  for (const pagina of paginas) {
    const claves = new Set(pagina.lineas.map((linea) => claveDeMargen(linea, pagina, cuerpo)));
    for (const clave of claves) {
      if (clave !== undefined) frecuencias.set(clave, (frecuencias.get(clave) ?? 0) + 1);
    }
  }
  return frecuencias;
}

export function filtrarLineas(crudas: readonly LineaCruda[], totalPaginas: number): LineaPreparada[] {
  const paginas = agruparPaginas(crudas);
  const centrales = paginas.flatMap((pagina) => pagina.lineas.filter((linea) => linea.y > 64 && linea.y < 475));
  const cuerpo = tamanoDelCuerpo(centrales.length > 0 ? centrales : paginas.flatMap((pagina) => pagina.lineas));
  const frecuencias = contarMargenes(paginas, cuerpo);
  const umbral = Math.max(2, Math.ceil(totalPaginas * 0.3));
  const resultado: LineaPreparada[] = [];
  for (const pagina of paginas) {
    for (const linea of pagina.lineas) {
      const clave = claveDeMargen(linea, pagina, cuerpo);
      if (clave !== undefined && (frecuencias.get(clave) ?? 0) >= umbral) continue;
      if (margenDe(linea, pagina, cuerpo) === "pie" && linea.tamano <= cuerpo * 0.8) continue;
      const texto = quitarMarcas(linea.texto);
      if (/\S/u.test(texto) && !esNumeroDePagina(texto) &&
        (texto === linea.texto || /[\p{L}\p{N}]/u.test(texto))) resultado.push({ ...linea, texto });
    }
  }
  return resultado;
}
