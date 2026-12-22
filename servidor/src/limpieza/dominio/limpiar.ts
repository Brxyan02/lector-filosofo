import { filtrarLineas, tamanoDelCuerpo, type LineaCruda, type LineaPreparada } from "./lineas.ts";
import { formarParrafos, interlineadoDelCuerpo } from "./parrafos.ts";

export interface CapituloLimpio {
  titulo: string;
  incluido: boolean;
  motivoOmitido: string | null;
  parrafos: string[];
}

type ClaseDeTitulo = "omision" | "principal" | "visual" | "epilogo";

interface Seccion {
  titulo: string | null;
  clase: ClaseDeTitulo | null;
  lineas: LineaPreparada[];
}

const SECCIONES_OMITIDAS = new Set([
  "portada", "creditos", "creditos y derechos", "derechos", "derechos de autor", "derechos reservados", "pagina legal",
  "dedicatoria", "indice", "indice general", "indice de contenidos", "prefacio", "prologo", "introduccion",
  "agradecimiento", "agradecimientos", "bibliografia", "nota", "notas", "notas finales", "apendice", "apendices",
  "sobre el autor", "sobre la autora",
]);
const NOTA_EDITORIAL = /^notas? (?:del|de la) (?:editor|editora|traductor|traductora)$/u;
const TITULO_NUMERADO = /^(?:capitulo|parte) (?:\p{Nd}+|[ivxlcdm]+)(?=$|[\s.:\-–—])/u;
const ROMANO = /^[IVXLCDM]+[.)]?$/u;
const META_CARACTERES = 15_000;

function normalizarTitulo(texto: string): string {
  return texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function clasificarTitulo(linea: LineaPreparada, cuerpo: number): ClaseDeTitulo | null {
  const { texto, tamano } = linea;
  if (texto.length > 120 || /(?:\.{2,}|…) ?\p{Nd}+$/u.test(texto)) return null;
  const normalizado = normalizarTitulo(texto);
  const nombre = normalizado.split(/[:.–—-]/u, 1)[0]?.trim() ?? "";
  if (SECCIONES_OMITIDAS.has(nombre) || NOTA_EDITORIAL.test(nombre) || /^apendice [a-z0-9]+$/u.test(nombre)) return "omision";
  if (nombre === "epilogo") return "epilogo";
  if (TITULO_NUMERADO.test(normalizado) || ROMANO.test(texto)) return "principal";
  if (texto.length > 80 || /[.!?;]$/u.test(texto)) return null;
  if (tamano >= cuerpo * 1.2) return "visual";
  if (texto.length <= 60 && /\p{Lu}/u.test(texto) && !/\p{Ll}/u.test(texto)) return "visual";
  return null;
}

function separarSecciones(lineas: LineaPreparada[], cuerpo: number): Seccion[] {
  const resultado: Seccion[] = [];
  let seccion: Seccion = { titulo: null, clase: null, lineas: [] };
  let encabezado: LineaPreparada | undefined;
  for (const linea of lineas) {
    const clase = clasificarTitulo(linea, cuerpo);
    if (clase === null) seccion.lineas.push(linea);
    else if (clase === "visual" && seccion.clase === "principal" && seccion.titulo !== null &&
      seccion.lineas.length === 0 && encabezado?.pagina === linea.pagina && linea.y - encabezado.y <= cuerpo * 4) {
      seccion.titulo += ` — ${linea.texto}`;
    }
    else {
      if (seccion.lineas.length > 0) resultado.push(seccion);
      seccion = { titulo: linea.texto, clase, lineas: [] };
      encabezado = linea;
    }
  }
  if (seccion.lineas.length > 0) resultado.push(seccion);
  return resultado;
}

function dividirPorLongitud(parrafos: string[]): CapituloLimpio[] {
  const capitulos: CapituloLimpio[] = [];
  let longitud = 0;
  let bloque: string[] = [];
  function agregarBloque() {
    capitulos.push({ titulo: `Capítulo ${String(capitulos.length + 1)}`, incluido: true, motivoOmitido: null, parrafos: bloque });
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
  const secciones = separarSecciones(lineas, cuerpo);
  const inicio = secciones.findIndex(({ clase }, indice) => clase === "principal" ||
    (clase === "visual" && !(indice === 0 && secciones.at(1)?.clase === "omision")));
  return secciones.flatMap((seccion, indice) => {
    const parrafos = formarParrafos(seccion.lineas, interlineado);
    if (seccion.titulo === null && inicio < 0) return dividirPorLongitud(parrafos);
    const motivoOmitido = seccion.clase === "omision" ? "Sección fuera del contenido principal"
      : seccion.clase !== "epilogo" && inicio >= 0 && indice < inicio ? "Antes del primer capítulo de contenido" : null;
    return [{ titulo: seccion.titulo ?? "Material preliminar", incluido: motivoOmitido === null, motivoOmitido, parrafos }];
  });
}
