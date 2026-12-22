import { Pressable, View } from "react-native";
import { etiquetaProgreso, porcentajeProgreso, type LibroInicio } from "../dominio/inicio";
import { BotonIcono, Icono, Texto } from "./componentes";
import { medidas } from "./paletas";
import { Portada } from "./portada";
import { usarTema } from "./tema";

interface PropsLibro {
  item: LibroInicio;
  alAbrir: (item: LibroInicio) => void;
  alOpciones: (item: LibroInicio) => void;
}

const sugerencia = "Mantén pulsado para marcar como favorito o borrar.";

export function BarraAvance({ progreso, alto = 3 }: { progreso: number; alto?: number }) {
  const { colores } = usarTema();
  const porcentaje = porcentajeProgreso(progreso);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Avance del libro"
      accessibilityValue={{ min: 0, max: 100, now: porcentaje, text: `${porcentaje.toString()} por ciento` }}
      style={{ height: alto, borderRadius: alto / 2, backgroundColor: colores.seleccionado, overflow: "hidden" }}>
      <View style={{ height: alto, width: `${porcentaje.toString()}%`, borderRadius: alto / 2, backgroundColor: colores.primario }} />
    </View>
  );
}

function Meta({ item }: { item: LibroInicio }) {
  const { colores } = usarTema();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Texto variante="secundario" style={{ fontSize: 13 }}>{etiquetaProgreso(item.progreso, item.ultimaEscucha !== null)}</Texto>
      {item.favorito && <Icono nombre="favorite" tamano={14} color={colores.primario} />}
    </View>
  );
}

function descripcion({ libro, favorito, progreso, ultimaEscucha }: LibroInicio): string {
  return `${libro.titulo}${favorito ? ", favorito" : ""}. ${ultimaEscucha === null ? "Nuevo" : `Avance ${porcentajeProgreso(progreso).toString()} por ciento`}.`;
}

export function LibroCuadricula({ item, alAbrir, alOpciones }: PropsLibro) {
  const { libro, progreso, ultimaEscucha } = item;
  return (
    <View style={{ flex: 1 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={descripcion(item)} accessibilityHint={sugerencia}
        style={{ gap: 8, minHeight: medidas.zonaTactil }}
        onPress={() => { alAbrir(item); }} onLongPress={() => { alOpciones(item); }}>
        <View style={{ gap: 6 }}>
          <Portada libro={libro} />
          {ultimaEscucha !== null && progreso > 0 && <BarraAvance progreso={progreso} />}
        </View>
        <View style={{ gap: 2, paddingRight: 36, minHeight: 56 }}>
          <Texto numberOfLines={2} style={{ fontSize: 14, fontWeight: "600" }}>{libro.titulo}</Texto>
          <Meta item={item} />
        </View>
      </Pressable>
      <View style={{ position: "absolute", right: -8, bottom: -4 }}>
        <BotonIcono icono="more-vert" etiqueta={`Más opciones de ${libro.titulo}`} alPulsar={() => { alOpciones(item); }} />
      </View>
    </View>
  );
}

export function LibroEscuchando({ item, alAbrir, alOpciones }: PropsLibro) {
  const { libro, progreso } = item;
  const { colores } = usarTema();
  return (
    <View style={{ backgroundColor: colores.superficie, borderRadius: medidas.radio, flexDirection: "row", alignItems: "center", paddingRight: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={descripcion(item)} accessibilityHint={sugerencia}
        style={{ flex: 1, flexDirection: "row", gap: medidas.espacio, minHeight: 96, alignItems: "center", padding: 12 }}
        onPress={() => { alAbrir(item); }} onLongPress={() => { alOpciones(item); }}>
        <View style={{ width: 56 }}><Portada libro={libro} /></View>
        <View style={{ flex: 1, gap: 8 }}>
          <Texto numberOfLines={2} style={{ fontWeight: "600" }}>{libro.titulo}</Texto>
          <BarraAvance progreso={progreso} />
          <Meta item={item} />
        </View>
      </Pressable>
      <BotonIcono icono="more-vert" etiqueta={`Más opciones de ${libro.titulo}`} alPulsar={() => { alOpciones(item); }} />
    </View>
  );
}
