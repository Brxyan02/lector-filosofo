import { Directory, File, Paths } from "expo-file-system";
import type { AlmacenPortadas } from "../dominio/portadas";
import { identificador } from "../dominio/validacion";

const carpeta = () => new Directory(Paths.document, "portadas");
const archivo = (libroId: string) => new File(carpeta(), `${identificador.parse(libroId)}.jpg`);

export const almacenPortadas: AlmacenPortadas = {
  existente(libroId) {
    const destino = archivo(libroId);
    return destino.exists && destino.size > 0 ? destino.uri : null;
  },
  async guardar(libroId, bytes) {
    carpeta().create({ idempotent: true, intermediates: true });
    const destino = archivo(libroId);
    destino.create({ overwrite: true });
    await destino.write(bytes);
    return destino.uri;
  },
  borrar(libroId) {
    const destino = archivo(libroId);
    if (destino.exists) destino.delete();
    return Promise.resolve();
  },
};
