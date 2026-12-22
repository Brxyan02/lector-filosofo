import { Pressable, View } from "react-native";
import { porcentajeProgreso, type LibroInicio } from "../dominio/inicio";
import { Texto } from "./componentes";
import { medidas } from "./paletas";
import { Portada } from "./portada";
import { usarTema } from "./tema";

interface PropsLibro {
  item: LibroInicio;
  alAbrir: (item: LibroInicio) => void;
  alOpciones: (item: LibroInicio) => void;
}

const sugerencia = "Mantén pulsado para marcar como favorito o borrar.";

export function BarraAvance({ progreso }: { progreso: number }) {
  const { colores } = usarTema();
  const porcentaje = porcentajeProgreso(progreso);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Avance del libro"
      accessibilityValue={{ min: 0, max: 100, now: porcentaje, text: `${porcentaje.toString()} por ciento` }}
      style={{ height: 6, borderRadius: 3, backgroundColor: colores.borde + "55", overflow: "hidden" }}>
      <View style={{ height: 6, width: `${porcentaje.toString()}%`, backgroundColor: colores.primario }} />
    </View>
  );
}

export function LibroCuadricula({ item, alAbrir, alOpciones }: PropsLibro) {
  const { libro, favorito } = item;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${libro.titulo}${favorito ? ", favorito" : ""}`}
      accessibilityHint={sugerencia} style={{ flex: 1, gap: 6, minHeight: medidas.zonaTactil }}
      onPress={() => { alAbrir(item); }} onLongPress={() => { alOpciones(item); }}>
      <Portada libro={libro} />
      <Texto numberOfLines={2} style={{ fontSize: 14 }}>{favorito ? `★ ${libro.titulo}` : libro.titulo}</Texto>
    </Pressable>
  );
}

export function LibroEscuchando({ item, alAbrir, alOpciones }: PropsLibro) {
  const { libro, progreso, favorito } = item;
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${libro.titulo}${favorito ? ", favorito" : ""}. Avance ${porcentajeProgreso(progreso).toString()} por ciento.`}
      accessibilityHint={sugerencia} style={{ flexDirection: "row", gap: medidas.espacio, minHeight: 96, alignItems: "center" }}
      onPress={() => { alAbrir(item); }} onLongPress={() => { alOpciones(item); }}>
      <View style={{ width: 64 }}><Portada libro={libro} /></View>
      <View style={{ flex: 1, gap: 8 }}>
        <Texto numberOfLines={2} style={{ fontWeight: "700" }}>{libro.titulo}</Texto>
        <BarraAvance progreso={progreso} />
        <Texto variante="secundario" style={{ fontSize: 14 }}>{porcentajeProgreso(progreso).toString()} % escuchado</Texto>
      </View>
    </Pressable>
  );
}
