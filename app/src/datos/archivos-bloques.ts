import { Directory, File, Paths } from "expo-file-system";
import type { ArchivosBloques } from "../dominio/descargas-bloques";
import { identificador } from "../dominio/validacion";

const carpeta = () => new Directory(Paths.document, "bloques");
const temporal = (id: string) => new File(carpeta(), `${identificador.parse(id)}.m4a.parcial`);
const completo = (id: string) => new File(carpeta(), `${identificador.parse(id)}.m4a`);

export const archivosBloques: ArchivosBloques = {
  crearTemporal(id) {
    carpeta().create({ idempotent: true, intermediates: true });
    const archivo = temporal(id);
    archivo.create();
    const abierto = archivo.open();
    return {
      escribir(bloque, posicion) {
        if (abierto.offset !== posicion) throw new Error("El bloque de audio llegó fuera de orden.");
        abierto.writeBytesSync(bloque);
      },
      cerrar() { abierto.close(); },
      tamano: () => archivo.size,
      async publicar() {
        const destino = completo(id);
        await archivo.move(destino);
        return destino.uri;
      },
    };
  },
  borrar(id) {
    for (const archivo of [temporal(id), completo(id)]) {
      if (archivo.exists) archivo.delete();
    }
  },
  tamano(id) {
    const archivo = completo(id);
    return archivo.exists ? archivo.size : 0;
  },
};
