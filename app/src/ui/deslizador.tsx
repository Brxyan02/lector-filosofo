import { useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import { ajustarVolumen, fraccionDesdePosicion, porcentajeDeVolumen, valorDesdeFraccion } from "@/dominio/sonido";
import { Texto } from "./componentes";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

const grosorPista = 6;
const diametro = 24;

export function Deslizador({ etiqueta, valor, alCambiar, alTerminar, deshabilitado = false }: {
  etiqueta: string;
  valor: number;
  alCambiar: (valor: number) => void;
  alTerminar: (valor: number) => void;
  deshabilitado?: boolean;
}) {
  const { colores } = usarTema();
  const [ancho, cambiarAncho] = useState(0);
  const anchoActual = useRef(0);
  const ultimo = useRef(valor);
  const arrastrando = useRef(false);
  const origen = useRef(0);
  const cambiar = useRef(alCambiar);
  const terminar = useRef(alTerminar);
  const bloqueado = useRef(deshabilitado);
  cambiar.current = alCambiar;
  terminar.current = alTerminar;
  bloqueado.current = deshabilitado;
  if (!arrastrando.current) ultimo.current = valor;

  const mover = (posicion: number) => {
    const nuevo = valorDesdeFraccion(fraccionDesdePosicion(posicion, anchoActual.current));
    if (nuevo === ultimo.current) return;
    ultimo.current = nuevo;
    cambiar.current(nuevo);
  };

  const gesto = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !bloqueado.current,
    onMoveShouldSetPanResponder: () => !bloqueado.current,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (evento) => {
      arrastrando.current = true;
      origen.current = evento.nativeEvent.locationX;
      mover(origen.current);
    },
    onPanResponderMove: (_evento, movimiento) => { mover(origen.current + movimiento.dx); },
    onPanResponderRelease: () => {
      arrastrando.current = false;
      terminar.current(ultimo.current);
    },
    onPanResponderTerminate: () => {
      arrastrando.current = false;
      terminar.current(ultimo.current);
    },
  })).current;

  const medir = (evento: LayoutChangeEvent) => {
    anchoActual.current = evento.nativeEvent.layout.width;
    cambiarAncho(evento.nativeEvent.layout.width);
  };

  const accesibilidad = (evento: { nativeEvent: { actionName: string } }) => {
    if (deshabilitado) return;
    const direccion = evento.nativeEvent.actionName === "increment" ? 1 : evento.nativeEvent.actionName === "decrement" ? -1 : null;
    if (direccion === null) return;
    const nuevo = ajustarVolumen(valor, direccion);
    alCambiar(nuevo);
    alTerminar(nuevo);
  };

  const porcentaje = porcentajeDeVolumen(valor);
  const posicion = Math.max(0, ancho - diametro) * Math.min(1, Math.max(0, valor));

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: medidas.espacio, opacity: deshabilitado ? 0.5 : 1 }}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={etiqueta}
        accessibilityValue={{ min: 0, max: 100, now: porcentaje, text: `${porcentaje.toString()} %` }}
        accessibilityActions={[{ name: "increment", label: "Subir" }, { name: "decrement", label: "Bajar" }]}
        accessibilityState={{ disabled: deshabilitado }}
        onAccessibilityAction={accesibilidad}
        onLayout={medir}
        {...gesto.panHandlers}
        style={{ flex: 1, height: medidas.zonaTactil, justifyContent: "center" }}
      >
        <View pointerEvents="none" style={{ height: grosorPista, borderRadius: medidas.pildora, backgroundColor: colores.seleccionado, borderWidth: 1, borderColor: colores.borde }}>
          <View style={{ width: posicion + diametro / 2, height: "100%", borderRadius: medidas.pildora, backgroundColor: colores.primario }} />
        </View>
        <View pointerEvents="none" style={{
          position: "absolute", left: posicion, width: diametro, height: diametro, borderRadius: medidas.pildora,
          backgroundColor: colores.primario, borderWidth: 2, borderColor: colores.superficie,
        }} />
      </View>
      <Texto accessible={false} style={{ width: 52, textAlign: "right", fontVariant: ["tabular-nums"] }}>{`${porcentaje.toString()} %`}</Texto>
    </View>
  );
}
