import type { ReactNode } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Boton, Icono, Texto, type NombreIcono } from "./componentes";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

const velo = "#00000066";

export interface AccionHoja {
  clave: string;
  etiqueta: string;
  icono: NombreIcono;
  peligrosa?: boolean;
  deshabilitada?: boolean;
  alPulsar: () => void;
}

export function HojaInferior({ visible, titulo, acciones, alCerrar }: {
  visible: boolean; titulo: string; acciones: readonly AccionHoja[]; alCerrar: () => void;
}) {
  const { colores } = usarTema();
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={alCerrar}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={alCerrar}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: velo }} />
        <View style={{
          backgroundColor: colores.superficie, borderTopLeftRadius: medidas.radio * 2, borderTopRightRadius: medidas.radio * 2,
          paddingTop: medidas.margen, paddingBottom: bottom + 8, paddingHorizontal: 8,
        }}>
          <Texto variante="titulo" numberOfLines={2} style={{ paddingHorizontal: 12, paddingBottom: 8 }}>{titulo}</Texto>
          {acciones.map((accion) => (
            <Pressable key={accion.clave} accessibilityRole="button" accessibilityLabel={accion.etiqueta}
              accessibilityState={{ disabled: accion.deshabilitada === true }} disabled={accion.deshabilitada === true}
              android_ripple={{ color: colores.texto + "15" }} onPress={accion.alPulsar}
              style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 12, borderRadius: medidas.radio,
                opacity: accion.deshabilitada === true ? 0.5 : 1 }}>
              <Icono nombre={accion.icono} color={accion.peligrosa === true ? colores.error : colores.texto} />
              <Texto style={{ color: accion.peligrosa === true ? colores.error : colores.texto }}>{accion.etiqueta}</Texto>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" accessibilityLabel="Cancelar" android_ripple={{ color: colores.texto + "15" }} onPress={alCerrar}
            style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 12, borderRadius: medidas.radio }}>
            <Icono nombre="close" />
            <Texto>Cancelar</Texto>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function Dialogo({ visible, titulo, mensaje, etiquetaConfirmar, peligroso = false, alConfirmar, alCerrar, hijos }: {
  visible: boolean; titulo: string; mensaje: string; etiquetaConfirmar?: string; peligroso?: boolean;
  alConfirmar?: () => void; alCerrar: () => void; hijos?: ReactNode;
}) {
  const { colores } = usarTema();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={alCerrar}>
      <View style={{ flex: 1, justifyContent: "center", padding: medidas.margen * 1.5 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={alCerrar}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: velo }} />
        <View accessibilityViewIsModal style={{ backgroundColor: colores.superficie, borderRadius: medidas.radio * 2, padding: medidas.margen, gap: medidas.espacio }}>
          <Texto variante="titulo">{titulo}</Texto>
          <Texto variante="secundario">{mensaje}</Texto>
          {hijos}
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Boton etiqueta={alConfirmar === undefined ? "Entendido" : "Cancelar"} variante="secundario" alPulsar={alCerrar} />
            {alConfirmar !== undefined && etiquetaConfirmar !== undefined && (
              <Boton etiqueta={etiquetaConfirmar} variante={peligroso ? "peligro" : "principal"} alPulsar={alConfirmar} />
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}
