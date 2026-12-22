import { getDocumentAsync } from "expo-document-picker";
import { File, FileMode } from "expo-file-system";
import { ErrorApi } from "../api";
import { pdfSeleccionado, validarPdfSeleccionado } from "../dominio/importacion";

const bytesPorBloquePdf = 256 * 1024;

async function leerPdf(archivo: File, mimeType: string | undefined) {
  const abierto = archivo.open(FileMode.ReadOnly);
  try {
    const bytes = abierto.size;
    validarPdfSeleccionado(mimeType, bytes);
    const contenido = new Uint8Array(bytes ?? 0);
    for (let posicion = 0; posicion < contenido.byteLength;) {
      const bloque = await abierto.readBytes(Math.min(bytesPorBloquePdf, contenido.byteLength - posicion));
      if (bloque.byteLength === 0) throw new ErrorApi("PDF_ILEGIBLE", "La lectura quedó incompleta.");
      contenido.set(bloque, posicion);
      posicion += bloque.byteLength;
    }
    return contenido.buffer;
  } finally {
    abierto.close();
  }
}

export async function seleccionarPdf() {
  const seleccion = await getDocumentAsync({ type: "application/pdf", multiple: false, copyToCacheDirectory: false });
  if (seleccion.canceled) return null;
  const archivo = seleccion.assets.at(0);
  const datos = pdfSeleccionado.safeParse(archivo);
  if (!datos.success || archivo === undefined) throw new ErrorApi("PDF_INVALIDO", "Selecciona otro PDF.");
  if (archivo.size !== undefined) validarPdfSeleccionado(datos.data.mimeType, archivo.size);
  if (/\p{Cc}/u.test(datos.data.name) || /[\uD800-\uDFFF]/u.test(datos.data.name)
    || encodeURIComponent(datos.data.name).length > 200) {
    throw new ErrorApi("nombre-invalido", "Acorta el nombre del archivo.");
  }
  try {
    const contenido = await leerPdf(new File(datos.data.uri), datos.data.mimeType);
    return { nombre: datos.data.name, contenido };
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    throw new ErrorApi("PDF_ILEGIBLE", "No se pudo leer el PDF.");
  }
}
