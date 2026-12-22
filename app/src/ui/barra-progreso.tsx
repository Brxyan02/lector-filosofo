import { useMemo, useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import {
  describirTiempo, duracionEstimada, formatearTiempo, posicionDeToque, segmentosDeBarra, tramosContinuos, type LineaDeTiempo,
} from "@/dominio/linea-de-tiempo";
import { Texto } from "./componentes";
import { usarTema } from "./tema";

const altoReposo = 4;
const altoArrastre = 8;
const altoCorte = 16;
const anchoCorte = 2;
const diametro = 16;
const zonaTactil = 48;
const opacidadBase = "59";
const opacidadListo = "73";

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
  const tramos = useMemo(() => tramosContinuos(segmentosDeBarra(linea, mostrada)), [linea, mostrada]);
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
  const arrastrando = arrastre !== null;
  const alto = arrastrando ? altoArrastre : altoReposo;
  const estimada = duracionEstimada(linea);
  const porcentaje = (segundo: number) => `${(total === 0 ? 0 : (segundo / total) * 100).toString()}%` as const;
  const centro = (zonaTactil - alto) / 2;
  return (
    <View style={{ gap: 0 }}>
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
        <View pointerEvents="none" style={{
          position: "absolute", left: 0, right: 0, top: centro, height: alto, borderRadius: alto / 2,
          overflow: "hidden", backgroundColor: colores.borde + opacidadBase,
        }}>
          {tramos.map((tramo) => (
            <View
              key={`${tramo.clase}-${tramo.inicio.toString()}`}
              style={{
                position: "absolute", top: 0, bottom: 0, left: porcentaje(tramo.inicio), width: porcentaje(tramo.fin - tramo.inicio),
                backgroundColor: tramo.clase === "reproducido" ? colores.primario : colores.primario + opacidadListo,
              }}
            />
          ))}
        </View>
        {linea.cortes.map((corte) => (
          <View key={`corte-${corte.toString()}`} pointerEvents="none" style={{
            position: "absolute", left: porcentaje(corte), marginLeft: -anchoCorte / 2, width: anchoCorte, height: altoCorte,
            top: (zonaTactil - altoCorte) / 2, backgroundColor: colores.fondo,
          }} />
        ))}
        {arrastrando && (
          <View pointerEvents="none" style={{
            position: "absolute", left: porcentaje(mostrada), marginLeft: -diametro / 2, top: (zonaTactil - diametro) / 2,
            width: diametro, height: diametro, borderRadius: diametro / 2, backgroundColor: colores.primario,
          }} />
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }} importantForAccessibility="no-hide-descendants">
        <Texto variante="secundario" style={{ fontSize: 13, fontVariant: ["tabular-nums"] }}>{formatearTiempo(mostrada)}</Texto>
        <Texto variante="secundario" style={{ fontSize: 13, fontVariant: ["tabular-nums"] }}>
          {`${estimada ? "~" : ""}${formatearTiempo(total)}`}
        </Texto>
      </View>
    </View>
  );
}
