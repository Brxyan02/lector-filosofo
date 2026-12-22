import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View, type TextProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

export function Pantalla({ children }: { children: ReactNode }) {
  const { colores } = usarTema();
  const { bottom, left, right } = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: colores.fondo }}
      contentContainerStyle={{
        paddingTop: medidas.margen, paddingBottom: medidas.margen + bottom, gap: medidas.espacio,
        paddingLeft: medidas.margen + left, paddingRight: medidas.margen + right,
      }}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      {children}
    </ScrollView>
  );
}

interface PropsTexto extends TextProps {
  variante?: "titulo" | "normal" | "secundario" | "error";
}

export function Texto({ variante = "normal", style, ...props }: PropsTexto) {
  const { colores } = usarTema();
  const color = variante === "error" ? colores.error : variante === "secundario" ? colores.secundario : colores.texto;
  return (
    <Text
      accessibilityRole={variante === "titulo" ? "header" : undefined}
      {...props}
      style={[{ color, fontSize: variante === "titulo" ? 22 : 16, fontWeight: variante === "titulo" ? "700" : "400" }, style]}
    />
  );
}

interface PropsBoton {
  etiqueta: string;
  accesibilidad?: string;
  alPulsar: () => void;
  deshabilitado?: boolean;
  variante?: "principal" | "secundario" | "peligro";
  seleccionado?: boolean;
}

export function Boton({ etiqueta, accesibilidad = etiqueta, alPulsar, variante = "principal", deshabilitado = false, seleccionado }: PropsBoton) {
  const { colores } = usarTema();
  const fondo = seleccionado ? colores.seleccionado : variante === "principal" ? colores.primario : colores.superficie;
  const color = variante === "peligro" ? colores.error : variante === "principal" && !seleccionado ? colores.sobrePrimario : colores.texto;
  return (
    <Pressable
      accessibilityRole={seleccionado === undefined ? "button" : "radio"}
      accessibilityState={{ disabled: deshabilitado, checked: seleccionado }}
      accessibilityLabel={accesibilidad}
      disabled={deshabilitado}
      onPress={alPulsar}
      android_ripple={{ color: variante === "principal" && !seleccionado ? colores.sobrePrimario + "35" : colores.texto + "20" }}
      style={{
        minHeight: medidas.zonaTactil, minWidth: medidas.zonaTactil, borderRadius: medidas.radio, overflow: "hidden",
        paddingVertical: 12, paddingHorizontal: 16, justifyContent: "center", backgroundColor: deshabilitado ? colores.superficie : fondo,
        borderWidth: seleccionado ? 2 : 1, borderColor: seleccionado ? colores.primario : colores.borde,
      }}
    >
      <Texto style={{ color: deshabilitado ? colores.secundario : color, fontWeight: "700", textAlign: "center" }}>{etiqueta}</Texto>
    </Pressable>
  );
}

export function Tarjeta({ children }: { children: ReactNode }) {
  const { colores } = usarTema();
  return (
    <View style={{
      backgroundColor: colores.superficie, borderColor: colores.borde, borderWidth: 1,
      borderRadius: medidas.radio, padding: 16, gap: medidas.espacio,
    }}>
      {children}
    </View>
  );
}

export function EstadoVacio({ titulo, mensaje }: { titulo: string; mensaje: string }) {
  return <Tarjeta><Texto variante="titulo">{titulo}</Texto><Texto variante="secundario">{mensaje}</Texto></Tarjeta>;
}

export function EstadoCargando({ mensaje = "Cargando…" }: { mensaje?: string }) {
  const { colores } = usarTema();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: medidas.espacio }}>
      <ActivityIndicator accessible={false} color={colores.primario} />
      <Texto accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>{mensaje}</Texto>
    </View>
  );
}

export function EstadoError({ mensaje, reintentar }: { mensaje: string; reintentar?: () => void }) {
  return (
    <Tarjeta>
      <Texto variante="error" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable>{mensaje}</Texto>
      {reintentar && <Boton etiqueta="Reintentar" variante="secundario" alPulsar={reintentar} />}
    </Tarjeta>
  );
}
