import { Directory, File, FileMode, Paths } from "expo-file-system";
import type { ArchivosCanciones } from "../dominio/musica";
import { identificador } from "../dominio/validacion";

const carpeta = () => new Directory(Paths.document, "musica");
const temporal = (id: string) => new File(carpeta(), `${identificador.parse(id)}.m4a.parcial`);
const completo = (id: string) => new File(carpeta(), `${identificador.parse(id)}.m4a`);

export const archivosCanciones: ArchivosCanciones = {
  crearTemporal(id, reanudar) {
    carpeta().create({ idempotent: true, intermediates: true });
    const archivo = temporal(id);
    if (!reanudar && archivo.exists) archivo.delete();
    if (!archivo.exists) archivo.create();
    const abierto = archivo.open(FileMode.ReadWrite);
    abierto.offset = archivo.size;
    return {
      escribir(bloque, posicion) {
        if (abierto.offset !== posicion) throw new Error("El bloque de audio llegó fuera de orden.");
        abierto.writeBytesSync(bloque);
      },
      cerrar() { abierto.close(); },
      tamano: () => archivo.size,
      async publicar() {
        const destino = completo(id);
        if (destino.exists) destino.delete();
        await archivo.move(destino);
        return destino.uri;
      },
    };
  },
  tamanoParcial(id) {
    const archivo = temporal(id);
    return archivo.exists ? archivo.size : 0;
  },
  tamano(id) {
    const archivo = completo(id);
    return archivo.exists ? archivo.size : 0;
  },
  uri: (id) => completo(id).uri,
  borrar(id) {
    for (const archivo of [temporal(id), completo(id)]) {
      if (archivo.exists) archivo.delete();
    }
  },
};
