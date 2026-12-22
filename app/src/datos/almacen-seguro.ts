import { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";
import { vinculacionGuardada, type AlmacenSeguro } from "../dominio/conexion";

const claveVinculacion = "vinculacion";

export const almacenSeguro: AlmacenSeguro = {
  async leer() {
    const guardada = await getItemAsync(claveVinculacion);
    if (guardada === null) return null;
    try {
      const resultado = vinculacionGuardada.safeParse(JSON.parse(guardada) as unknown);
      return resultado.success ? resultado.data : null;
    } catch {
      return null;
    }
  },
  guardar: (vinculacion) => setItemAsync(claveVinculacion, JSON.stringify(vinculacionGuardada.parse(vinculacion))),
  borrar: () => deleteItemAsync(claveVinculacion),
};
