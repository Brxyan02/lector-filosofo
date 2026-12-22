import type { Libro } from "@lector/contratos";
import { Image, View, type DimensionValue } from "react-native";
import { colorPortada, COLOR_TEXTO_PORTADA } from "../dominio/portadas";
import { usarPortada } from "../estado/portadas";
import { medidas } from "./paletas";
import { Texto } from "./componentes";

export function Portada({ libro, ancho = "100%" }: { libro: Libro; ancho?: DimensionValue }) {
  const uri = usarPortada(libro.id);
  const base = { width: ancho, aspectRatio: 2 / 3, borderRadius: medidas.radio / 2, overflow: "hidden" } as const;
  if (uri !== null) {
    return <Image accessible={false} source={{ uri }} resizeMode="cover" style={base} />;
  }
  return (
    <View accessible={false} style={[base, { backgroundColor: colorPortada(libro.titulo), justifyContent: "center", padding: 8 }]}>
      <Texto numberOfLines={5} style={{ color: COLOR_TEXTO_PORTADA, fontSize: 14, fontWeight: "700", textAlign: "center" }}>
        {libro.titulo}
      </Texto>
    </View>
  );
}
