import { getDocumentAsync } from "expo-document-picker";
import { File, FileMode } from "expo-file-system";
import { ErrorApi } from "../api";
import { audioSeleccionado, validarAudioSeleccionado } from "../dominio/musica";

const bytesPorBloque = 256 * 1024;

async function leerAudio(archivo: File, mimeType: string | undefined) {
  const abierto = archivo.open(FileMode.ReadOnly);
  try {
    const bytes = abierto.size;
    validarAudioSeleccionado(mimeType, bytes);
    const contenido = new Uint8Array(bytes ?? 0);
    for (let posicion = 0; posicion < contenido.byteLength;) {
      const bloque = await abierto.readBytes(Math.min(bytesPorBloque, contenido.byteLength - posicion));
      if (bloque.byteLength === 0) throw new ErrorApi("AUDIO_ILEGIBLE", "La lectura quedó incompleta.");
      contenido.set(bloque, posicion);
      posicion += bloque.byteLength;
    }
    return contenido.buffer;
  } finally {
    abierto.close();
  }
}

export async function seleccionarAudio() {
  const seleccion = await getDocumentAsync({ type: "audio/*", multiple: false, copyToCacheDirectory: false });
  if (seleccion.canceled) return null;
  const archivo = seleccion.assets.at(0);
  const datos = audioSeleccionado.safeParse(archivo);
  if (!datos.success || archivo === undefined) throw new ErrorApi("AUDIO_INVALIDO", "Selecciona otro audio.");
  if (datos.data.size !== undefined) validarAudioSeleccionado(datos.data.mimeType, datos.data.size);
  if (/\p{Cc}/u.test(datos.data.name) || /[\uD800-\uDFFF]/u.test(datos.data.name)
    || encodeURIComponent(datos.data.name).length > 200) {
    throw new ErrorApi("nombre-invalido", "Acorta el nombre del audio y vuelve a seleccionarlo.");
  }
  try {
    const contenido = await leerAudio(new File(datos.data.uri), datos.data.mimeType);
    return { nombre: datos.data.name, contenido };
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    throw new ErrorApi("AUDIO_ILEGIBLE", "No se pudo leer el audio.");
  }
}
