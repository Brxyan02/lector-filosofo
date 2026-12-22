export interface LineaCruda {
  readonly texto: string;
  readonly pagina: number;
  readonly y: number;
  readonly tamano: number;
}

export interface TextoCrudo {
  readonly titulo: string | undefined;
  readonly paginas: number;
  readonly lineas: readonly LineaCruda[];
}

export const MAXIMO_BYTES_PDF = 50 * 1024 * 1024;
export const MAXIMO_PAGINAS = 1000;
const MINIMO_CARACTERES_POR_PAGINA = 200;
const TITULO_MAXIMO = 120;
const segmentador = new Intl.Segmenter("es");

export const motivosPdf = {
  danado: "El PDF está dañado",
  cifrado: "El PDF está cifrado",
  paginas: "El PDF supera las 1000 páginas",
  sinTexto: "PDF sin texto seleccionable",
  contenido: "El PDF supera el límite de texto",
  tiempo: "El PDF supera el tiempo de procesamiento",
} as const;

export type MotivoPdf = typeof motivosPdf[keyof typeof motivosPdf];

export class PdfRechazado extends Error {
  readonly motivo: MotivoPdf;

  constructor(motivo: MotivoPdf) {
    super(motivo);
    this.motivo = motivo;
  }
}

export function comprobarPaginas(paginas: number): void {
  if (paginas < 1) throw new PdfRechazado(motivosPdf.danado);
  if (paginas > MAXIMO_PAGINAS) throw new PdfRechazado(motivosPdf.paginas);
}

export function comprobarTexto(lineas: readonly LineaCruda[], paginas: number): void {
  const caracteres = lineas.reduce((total, { texto }) => total + texto.length, 0);
  if (caracteres < MINIMO_CARACTERES_POR_PAGINA * paginas) {
    throw new PdfRechazado(motivosPdf.sinTexto);
  }
}

export function limitarTitulo(titulo: string | undefined): string | undefined {
  const limpio = titulo?.trim().replaceAll(/\p{Cc}/gu, "").trim();
  if (!limpio) return undefined;
  let resultado = "";
  for (const { segment } of segmentador.segment(limpio)) {
    if (resultado.length + segment.length > TITULO_MAXIMO) break;
    resultado += segment;
  }
  return resultado || undefined;
}

export function tituloDesdeNombre(nombre: string): string {
  const archivo = nombre.split(/[/\\]/).at(-1) ?? "";
  return limitarTitulo(archivo.replace(/\.[^.]+$/, "")) ?? "Libro sin título";
}
