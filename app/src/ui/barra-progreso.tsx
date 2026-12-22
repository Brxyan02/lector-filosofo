import { useMemo, useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import { describirTiempo, formatearTiempo, posicionDeToque, segmentosDeBarra, type ClaseDeTramo, type LineaDeTiempo } from "@/dominio/linea-de-tiempo";
import { Texto } from "./componentes";
import { usarTema } from "./tema";

const alto = 14;
const zonaTactil = 48;

export function BarraDeProgreso({ linea, posicion, alSaltar }: {
  linea: LineaDeTiempo;
  posicion: number;
  alSaltar: (segundo: number) => void;
}) {
  const { colores } = usarTema();
  const [ancho, cambiarAncho] = useState(0);
  const [arrastre, cambiarArrastre] = useState<number | null>(null);
  const referencia = useRef({ ancho: 0, total: 0, izquierda: 0, alSaltar });
  referencia.current = { ...referencia.current, ancho, total: linea.duracionTotal, alSaltar };
  const mostrada = arrastre ?? posicion;
  const segmentos = useMemo(() => segmentosDeBarra(linea, mostrada), [linea, mostrada]);
  const gestos = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (evento) => {
      const { locationX, pageX } = evento.nativeEvent;
      referencia.current.izquierda = pageX - locationX;
      cambiarArrastre(posicionDeToque(locationX, referencia.current.ancho, referencia.current.total));
    },
    onPanResponderMove: (evento) => {
      cambiarArrastre(posicionDeToque(evento.nativeEvent.pageX - referencia.current.izquierda, referencia.current.ancho, referencia.current.total));
    },
    onPanResponderRelease: (evento) => {
      const destino = posicionDeToque(evento.nativeEvent.pageX - referencia.current.izquierda, referencia.current.ancho, referencia.current.total);
      cambiarArrastre(null);
      referencia.current.alSaltar(destino);
    },
    onPanResponderTerminate: () => { cambiarArrastre(null); },
  }), []);
  const total = linea.duracionTotal;
  const estilos: Record<ClaseDeTramo, object> = {
    reproducido: { backgroundColor: colores.primario },
    listo: { backgroundColor: colores.secundario },
    generando: { backgroundColor: colores.seleccionado, borderWidth: 1, borderColor: colores.primario },
    "sin-generar": { backgroundColor: colores.superficie, borderWidth: 1, borderStyle: "dashed", borderColor: colores.borde },
  };
  const porcentaje = (segundo: number) => `${(total === 0 ? 0 : (segundo / total) * 100).toString()}%` as const;
  return (
    <View style={{ gap: 4 }}>
      <View
        {...gestos.panHandlers}
        onLayout={(evento: LayoutChangeEvent) => { cambiarAncho(evento.nativeEvent.layout.width); }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Progreso del libro"
        accessibilityValue={{ min: 0, max: Math.round(total), now: Math.round(mostrada), text: `${describirTiempo(mostrada)} de ${describirTiempo(total)}` }}
        accessibilityActions={[{ name: "increment", label: "Avanzar 30 segundos" }, { name: "decrement", label: "Retroceder 15 segundos" }]}
        onAccessibilityAction={(evento) => {
          alSaltar(evento.nativeEvent.actionName === "increment" ? mostrada + 30 : mostrada - 15);
        }}
        style={{ height: zonaTactil, justifyContent: "center" }}
      >
        <View style={{ height: alto, borderRadius: alto / 2, overflow: "hidden" }}>
          {segmentos.map((segmento) => (
            <View
              key={`${segmento.inicio.toString()}-${segmento.clase}`}
              style={[{
                position: "absolute", top: 0, bottom: 0, left: porcentaje(segmento.inicio), width: porcentaje(segmento.fin - segmento.inicio),
              }, estilos[segmento.clase]]}
            />
          ))}
          {linea.cortes.map((corte) => (
            <View key={`corte-${corte.toString()}`} style={{
              position: "absolute", top: 0, bottom: 0, left: porcentaje(corte), width: 3, marginLeft: -1.5, backgroundColor: colores.fondo,
            }} />
          ))}
        </View>
        <View pointerEvents="none" style={{
          position: "absolute", left: porcentaje(mostrada), marginLeft: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: colores.texto,
        }} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }} importantForAccessibility="no-hide-descendants">
        <Texto variante="secundario" style={{ fontVariant: ["tabular-nums"] }}>{formatearTiempo(mostrada)}</Texto>
        <Texto variante="secundario" style={{ fontVariant: ["tabular-nums"] }}>{formatearTiempo(total)}</Texto>
      </View>
    </View>
  );
}
