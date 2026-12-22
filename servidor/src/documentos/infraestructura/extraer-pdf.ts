import { fileURLToPath } from "node:url";
import { getDocument, PasswordException, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";
import { z } from "zod";
import { agruparLineas, type Fragmento } from "../dominio/agrupar-lineas.ts";
import { comprobarPaginas, comprobarTexto, limitarTitulo, motivosPdf, PdfRechazado, type LineaCruda, type TextoCrudo } from "../dominio/documento.ts";

const metadatosPdf = z.object({ Title: z.string().optional() });
const matriz = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]);
const punto = z.tuple([z.number(), z.number()]);
const recursos = (carpeta: string) =>
  fileURLToPath(new URL(`../${carpeta}/`, import.meta.resolve("pdfjs-dist")));
const MAXIMO_FRAGMENTOS = 1_000_000;
const MAXIMO_CARACTERES = 10_000_000;

type DocumentoPDF = Awaited<ReturnType<typeof getDocument>["promise"]>;
type PaginaPDF = Awaited<ReturnType<DocumentoPDF["getPage"]>>;
type NodoEstructura = Awaited<ReturnType<PaginaPDF["getStructTree"]>>;
const ROLES_OMITIDOS = new Set(["Table", "Figure", "Caption"]);

function identificarContenidoOmitido(raiz: NodoEstructura | null): Set<string> {
  const ids = new Set<string>();
  if (raiz === null) return ids;
  const pendientes: { nodo: NodoEstructura["children"][number]; omitir: boolean }[] = [{ nodo: raiz, omitir: false }];
  for (let actual = pendientes.pop(); actual !== undefined; actual = pendientes.pop()) {
    const { nodo, omitir } = actual;
    if ("role" in nodo) {
      const omitirHijos = omitir || ROLES_OMITIDOS.has(nodo.role);
      for (const hijo of nodo.children) pendientes.push({ nodo: hijo, omitir: omitirHijos });
    } else if (omitir && nodo.type === "content") {
      ids.add(nodo.id);
    }
  }
  return ids;
}

interface Presupuesto {
  fragmentos: number;
  caracteres: number;
}

async function extraerPagina(documento: DocumentoPDF, numero: number, presupuesto: Presupuesto): Promise<LineaCruda[]> {
  const pagina = await documento.getPage(numero);
  try {
    const viewport = pagina.getViewport({ scale: 1 });
    const omitirIds = identificarContenidoOmitido(await pagina.getStructTree());
    const contenido = await pagina.getTextContent({ includeMarkedContent: omitirIds.size > 0 });
    presupuesto.fragmentos -= contenido.items.length;
    if (presupuesto.fragmentos < 0) throw new PdfRechazado(motivosPdf.contenido);
    const fragmentos: Fragmento[] = [];
    const omitidos: boolean[] = [];
    for (const item of contenido.items) {
      if (!("str" in item)) {
        if (item.type === "endMarkedContent") omitidos.pop();
        else omitidos.push(omitidos.at(-1) === true || omitirIds.has(item.id));
        continue;
      }
      if (omitidos.at(-1) === true || item.str === "") continue;
      presupuesto.caracteres -= item.str.length;
      if (presupuesto.caracteres < 0) throw new PdfRechazado(motivosPdf.contenido);
      const transformacion = matriz.safeParse(item.transform);
      if (!transformacion.success) continue;
      const [, , c, d, origenX, origenY] = transformacion.data;
      const posicion = punto.safeParse(viewport.convertToViewportPoint(origenX, origenY));
      if (!posicion.success) continue;
      const [x, y] = posicion.data;
      const tamano = Math.hypot(c, d) * viewport.userUnit;
      if (!Number.isFinite(tamano) || !Number.isFinite(item.width) || tamano <= 0) continue;
      fragmentos.push({ texto: item.str, x, y, tamano, ancho: item.width * viewport.userUnit });
    }
    return agruparLineas(fragmentos, numero);
  } finally {
    pagina.cleanup();
  }
}

export async function extraerPdf(datos: Uint8Array): Promise<TextoCrudo> {
  const tarea = getDocument({
    data: datos,
    stopAtErrors: true,
    verbosity: VerbosityLevel.ERRORS,
    cMapUrl: recursos("cmaps"),
    standardFontDataUrl: recursos("standard_fonts"),
  });
  try {
    const documento = await tarea.promise;
    const paginas = documento.numPages;
    if (await documento.getPermissions() !== null) throw new PdfRechazado(motivosPdf.cifrado);
    comprobarPaginas(paginas);
    const metadatos = await documento.getMetadata();
    const titulo = limitarTitulo(metadatosPdf.safeParse(metadatos.info).data?.Title);
    const lineas: LineaCruda[] = [];
    const presupuesto = { fragmentos: MAXIMO_FRAGMENTOS, caracteres: MAXIMO_CARACTERES };
    for (let numero = 1; numero <= paginas; numero++) {
      for (const linea of await extraerPagina(documento, numero, presupuesto)) lineas.push(linea);
    }
    comprobarTexto(lineas, paginas);
    return { titulo, paginas, lineas };
  } catch (error) {
    if (error instanceof PdfRechazado) throw error;
    if (error instanceof PasswordException) throw new PdfRechazado(motivosPdf.cifrado);
    throw new PdfRechazado(motivosPdf.danado);
  } finally {
    await tarea.destroy();
  }
}
