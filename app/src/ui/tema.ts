import { useColorScheme } from "react-native";
import { resolverTema } from "../dominio/tema";
import { usarAplicacion } from "../estado/aplicacion";
import { colores } from "./paletas";

export function usarTema() {
  const sistema = useColorScheme();
  const aplicacion = usarAplicacion();
  const tema = resolverTema(aplicacion.estado === "lista" ? aplicacion.preferencias.tema : "sistema", sistema);
  return { tema, colores: tema === "claro" ? colores.claro : colores.oscuro };
}
