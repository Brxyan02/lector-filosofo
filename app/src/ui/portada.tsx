import type { Libro } from "@lector/contratos";
import { Image, View, type DimensionValue } from "react-native";
import { colorPortada, COLOR_TEXTO_PORTADA } from "../dominio/portadas";
import { usarPortada } from "../estado/portadas";
import { medidas } from "./paletas";
import { Texto } from "./componentes";

export function Portada({ libro, ancho = "100%" }: { libro: Libro; ancho?: DimensionValue }) {
  const uri = usarPortada(libro.id);
  const forma = { width: ancho, aspectRatio: 2 / 3, borderRadius: medidas.radio } as const;
  return (
    <View accessible={false} style={[forma, { elevation: 2, shadowColor: "#000000", shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } }]}>
      {uri !== null ? (
        <Image accessible={false} accessibilityIgnoresInvertColors source={{ uri }} resizeMode="cover" style={[forma, { width: "100%" }]} />
      ) : (
        <View style={[forma, { width: "100%", overflow: "hidden", backgroundColor: colorPortada(libro.titulo), justifyContent: "center", padding: 10 }]}>
          <Texto numberOfLines={5} style={{ color: COLOR_TEXTO_PORTADA, fontSize: 14, fontWeight: "700", textAlign: "center" }}>
            {libro.titulo}
          </Texto>
        </View>
      )}
    </View>
  );
}
