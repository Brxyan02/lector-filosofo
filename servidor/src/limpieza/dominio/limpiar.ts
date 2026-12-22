import { filtrarLineas, tamanoDelCuerpo, type LineaCruda, type LineaPreparada } from "./lineas.ts";
import { anchoDelCuerpo, formarParrafos, interlineadoDelCuerpo } from "./parrafos.ts";

export type TipoCapitulo = "contenido" | "prefacio" | "prologo" | "introduccion" | "nota" | "agradecimientos" | "otro";

export interface CapituloLimpio {
  titulo: string;
  tipo: TipoCapitulo;
  incluido: boolean;
  motivoOmitido: string | null;
  parrafos: string[];
}

type ClaseDeTitulo = "omision" | "principal" | "visual" | "epilogo";

interface Seccion {
  titulo: string | null;
  clase: ClaseDeTitulo | null;
  encabezado: LineaPreparada | null;
  lineas: LineaPreparada[];
}

const SECCIONES_OMITIDAS = new Set([
  "portada", "creditos", "creditos y derechos", "derechos", "derechos de autor", "derechos reservados", "pagina legal",
  "dedicatoria", "indice", "indice general", "indice de contenidos", "prefacio", "prologo", "introduccion",
  "agradecimiento", "agradecimientos", "bibliografia", "nota", "notas", "notas finales", "apendice", "apendices",
  "sobre el autor", "sobre la autora",
]);
const NOTA_EDITORIAL = /^notas? (?:del|de la) (?:editor|editora|traductor|traductora)$/u;
const PREFIJO_OMITIDO = /^(?:prologo|prefacio|introduccion|notas?|agradecimientos?|dedicatoria|indice|creditos|bibliografia|apendices?|sobre el autor|sobre la autora)(?=$|[\s:.,–—-])/u;
const ORDINAL = "primera|segunda|tercera|cuarta|quinta|sexta|septima|octava|novena|decima|ultima";
const TITULO_NUMERADO = new RegExp(`^(?:(?:capitulo|parte|libro) (?:\\p{Nd}+|[ivxlcdm]+)|(?:${ORDINAL}|unica) parte|libro (?:${ORDINAL}|primero|segundo|tercero|cuarto|quinto|unico))(?=$|[\\s.:\\-–—])`, "u");
const ROMANO = /^[IVXLCDM]+[.)]?$/u;
const INICIALES = /^(?:\p{Lu}\.\s?)+:?$/u;
const META_CARACTERES = 15_000;
const MINIMO_CAPITULO = 600;
const MAXIMO_PREFIJO = 80;

function normalizarTitulo(texto: string): string {
  return texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

const TIPOS_POR_PREFIJO: readonly (readonly [RegExp, TipoCapitulo])[] = [
  [/^prologo(?=$|[\s:.,–—-])/u, "prologo"],
  [/^prefacio(?=$|[\s:.,–—-])/u, "prefacio"],
  [/^introduccion(?=$|[\s:.,–—-])/u, "introduccion"],
  [/^notas?(?=$|[\s:.,–—-])/u, "nota"],
  [/^agradecimientos?(?=$|[\s:.,–—-])/u, "agradecimientos"],
];

function tipoDeSeccion(titulo: string | null): TipoCapitulo {
  if (titulo === null) return "otro";
  const normalizado = normalizarTitulo(titulo).trim();
  return TIPOS_POR_PREFIJO.find(([patron]) => patron.test(normalizado))?.[1] ?? "otro";
}

function hayEspacio(distancia: number | undefined, cuerpo: number): boolean {
  return distancia === undefined || distancia < 0 || distancia >= cuerpo * 1.5;
}

function estaAislada(lineas: readonly LineaPreparada[], indice: number, cuerpo: number): boolean {
  const linea = lineas.at(indice);
  if (linea === undefined) return false;
  const anterior = indice === 0 ? undefined : lineas.at(indice - 1);
  const siguiente = lineas.at(indice + 1);
  const antes = anterior?.pagina !== linea.pagina ? undefined : linea.y - anterior.y;
  const despues = siguiente?.pagina !== linea.pagina ? undefined : siguiente.y - linea.y;
  return hayEspacio(antes, cuerpo) && hayEspacio(despues, cuerpo);
}

function esTituloDeSeccion(nombre: string): boolean {
  return SECCIONES_OMITIDAS.has(nombre) || NOTA_EDITORIAL.test(nombre) || /^apendice [a-z0-9]+$/u.test(nombre);
}

function clasificarTitulo(lineas: readonly LineaPreparada[], indice: number, cuerpo: number): ClaseDeTitulo | null {
  const linea = lineas.at(indice);
  if (linea === undefined) return null;
  const { texto, tamano } = linea;
  if (texto.length > 120 || /(?:\.{2,}|…) ?\p{Nd}+$/u.test(texto)) return null;
  const normalizado = normalizarTitulo(texto);
  const nombre = normalizado.split(/[:.–—-]/u, 1)[0]?.trim() ?? "";
  const destacada = tamano >= cuerpo * 1.2 || estaAislada(lineas, indice, cuerpo);
  if (esTituloDeSeccion(nombre)) return "omision";
  if (texto.length <= MAXIMO_PREFIJO && destacada && !/[,;:]$/u.test(texto) && PREFIJO_OMITIDO.test(normalizado)) return "omision";
  if (nombre === "epilogo") return "epilogo";
  if (TITULO_NUMERADO.test(normalizado) || ROMANO.test(texto)) return "principal";
  if (texto.length > 80 || /[.!?;:]$/u.test(texto) || INICIALES.test(texto)) return null;
  if (tamano >= cuerpo * 1.2) return "visual";
  if (texto.length <= 60 && /\p{Lu}/u.test(texto) && !/\p{Ll}/u.test(texto) && estaAislada(lineas, indice, cuerpo)) return "visual";
  return null;
}

function separarSecciones(lineas: LineaPreparada[], cuerpo: number): Seccion[] {
  const resultado: Seccion[] = [];
  let seccion: Seccion = { titulo: null, clase: null, encabezado: null, lineas: [] };
  lineas.forEach((linea, indice) => {
    const clase = clasificarTitulo(lineas, indice, cuerpo);
    const encabezado = seccion.encabezado;
    if (clase === null) seccion.lineas.push(linea);
    else if (clase === "visual" && seccion.clase === "principal" && seccion.titulo !== null &&
      seccion.lineas.length === 0 && encabezado?.pagina === linea.pagina && linea.y - encabezado.y <= cuerpo * 4) {
      seccion.titulo += ` — ${linea.texto}`;
    }
    else {
      if (seccion.lineas.length > 0) resultado.push(seccion);
      seccion = { titulo: linea.texto, clase, encabezado: linea, lineas: [] };
    }
  });
  if (seccion.lineas.length > 0) resultado.push(seccion);
  return resultado;
}

function longitudDe(seccion: Seccion): number {
  return seccion.lineas.reduce((total, { texto }) => total + texto.length + 1, 0);
}

function esDiminuta(seccion: Seccion): boolean {
  return seccion.titulo !== null && (seccion.clase === "visual" || seccion.clase === null) && longitudDe(seccion) < MINIMO_CAPITULO;
}

function lineasConTitulo(seccion: Seccion): LineaPreparada[] {
  return seccion.encabezado === null ? seccion.lineas : [seccion.encabezado, ...seccion.lineas];
}

function fusionarDiminutas(secciones: Seccion[]): Seccion[] {
  const resultado: Seccion[] = [];
  for (const seccion of secciones) {
    const anterior = resultado.at(-1);
    if (esDiminuta(seccion) && anterior?.clase === "omision") anterior.lineas.push(...lineasConTitulo(seccion));
    else resultado.push(seccion);
  }
  return resultado;
}

function dividirPorLongitud(parrafos: string[]): CapituloLimpio[] {
  const capitulos: CapituloLimpio[] = [];
  let longitud = 0;
  let bloque: string[] = [];
  function agregarBloque() {
    capitulos.push({ titulo: `Capítulo ${String(capitulos.length + 1)}`, tipo: "contenido", incluido: true, motivoOmitido: null, parrafos: bloque });
    bloque = [];
    longitud = 0;
  }
  for (const parrafo of parrafos) {
    const siguienteLongitud = longitud + parrafo.length + 1;
    if (bloque.length > 0 && siguienteLongitud > META_CARACTERES &&
      siguienteLongitud - META_CARACTERES >= META_CARACTERES - longitud) agregarBloque();
    bloque.push(parrafo);
    longitud += parrafo.length + 1;
  }
  if (bloque.length > 0) agregarBloque();
  return capitulos;
}

export function limpiar(crudas: readonly LineaCruda[], totalPaginas: number): CapituloLimpio[] {
  const lineas = filtrarLineas(crudas, totalPaginas);
  const cuerpo = tamanoDelCuerpo(lineas);
  const interlineado = interlineadoDelCuerpo(lineas, cuerpo);
  const secciones = fusionarDiminutas(separarSecciones(lineas, cuerpo));
  const ancho = anchoDelCuerpo(lineas);
  const inicio = secciones.findIndex((seccion, indice) => seccion.clase === "principal" ||
    (seccion.clase === "visual" && !(esDiminuta(seccion) && secciones.at(indice + 1)?.clase === "omision") &&
      !(indice === 0 && secciones.at(1)?.clase === "omision")));
  return secciones.flatMap((seccion, indice) => {
    const parrafos = formarParrafos(seccion.lineas, interlineado, ancho);
    if (seccion.titulo === null && inicio < 0) return dividirPorLongitud(parrafos);
    const motivoOmitido = seccion.clase === "omision" ? "Sección fuera del contenido principal"
      : seccion.clase !== "epilogo" && inicio >= 0 && indice < inicio ? "Antes del primer capítulo de contenido" : null;
    const tipo = motivoOmitido === null ? "contenido" : tipoDeSeccion(seccion.titulo);
    return [{ titulo: seccion.titulo ?? "Material preliminar", tipo, incluido: tipo === "contenido", motivoOmitido, parrafos }];
  });
}
