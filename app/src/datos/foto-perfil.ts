import { getDocumentAsync } from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { ErrorApi } from "../api";
import { validarFoto } from "../dominio/perfil";

const carpeta = () => new Directory(Paths.document, "perfil");

export function borrarFotoGuardada(uri: string | null) {
  if (uri === null) return;
  const archivo = new File(uri);
  if (archivo.exists && archivo.parentDirectory.uri === carpeta().uri) archivo.delete();
}

export async function elegirFotoPerfil(): Promise<string | null> {
  const seleccion = await getDocumentAsync({ type: "image/*", multiple: false, copyToCacheDirectory: true });
  if (seleccion.canceled) return null;
  const elegido = seleccion.assets.at(0);
  if (elegido === undefined) throw new ErrorApi("foto-no-admitida", "Elige una imagen JPG, PNG o WebP.");
  const origen = new File(elegido.uri);
  try {
    const extension = validarFoto(elegido.mimeType, elegido.size ?? origen.size);
    carpeta().create({ idempotent: true, intermediates: true });
    const destino = new File(carpeta(), `foto-${Date.now().toString()}.${extension}`);
    await origen.copy(destino);
    return destino.uri;
  } finally {
    if (origen.exists) origen.delete();
  }
}
