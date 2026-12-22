import { useSafeAreaInsets } from "react-native-safe-area-context";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

export function usarEstiloLista() {
  const { colores } = usarTema();
  const { bottom, left, right } = useSafeAreaInsets();
  return {
    style: { flex: 1, backgroundColor: colores.fondo },
    contentContainerStyle: {
      paddingTop: medidas.margen, paddingBottom: medidas.margen + bottom, gap: medidas.espacio,
      paddingLeft: medidas.margen + left, paddingRight: medidas.margen + right,
    },
    contentInsetAdjustmentBehavior: "automatic",
    keyboardShouldPersistTaps: "handled",
  } as const;
}
