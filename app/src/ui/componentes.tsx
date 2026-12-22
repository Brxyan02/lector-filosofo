import { MaterialIcons } from "@expo/vector-icons";
import { useState, type ComponentProps, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, TextInput, View, type TextInputProps, type TextProps } from "react-native";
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

export type NombreIcono = ComponentProps<typeof MaterialIcons>["name"];

export function Icono({ nombre, tamano = medidas.tamanoIcono, color }: { nombre: NombreIcono; tamano?: number; color?: string }) {
  const { colores } = usarTema();
  return <MaterialIcons accessible={false} name={nombre} size={tamano} color={color ?? colores.texto} />;
}

interface PropsBotonIcono {
  icono: NombreIcono;
  etiqueta: string;
  alPulsar: () => void;
  deshabilitado?: boolean;
  variante?: "simple" | "tonal" | "principal";
  tamano?: number;
  seleccionado?: boolean;
}

export function BotonIcono({ icono, etiqueta, alPulsar, deshabilitado = false, variante = "simple", tamano = medidas.zonaTactil, seleccionado }: PropsBotonIcono) {
  const { colores } = usarTema();
  const fondo = variante === "principal" ? colores.primario : variante === "tonal" || seleccionado ? colores.seleccionado : "transparent";
  const color = deshabilitado ? colores.secundario : variante === "principal" ? colores.sobrePrimario : colores.texto;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: deshabilitado, selected: seleccionado }}
      disabled={deshabilitado}
      onPress={alPulsar}
      android_ripple={{ color: colores.texto + "20", borderless: false }}
      style={{
        width: tamano, height: tamano, borderRadius: medidas.pildora, overflow: "hidden",
        alignItems: "center", justifyContent: "center", backgroundColor: fondo, opacity: deshabilitado ? 0.5 : 1,
      }}
    >
      <Icono nombre={icono} color={color} tamano={tamano > medidas.zonaTactil ? 32 : medidas.tamanoIcono} />
    </Pressable>
  );
}

interface PropsBoton {
  etiqueta: string;
  accesibilidad?: string;
  alPulsar: () => void;
  deshabilitado?: boolean;
  variante?: "principal" | "secundario" | "peligro";
  seleccionado?: boolean;
  icono?: NombreIcono;
}

export function Boton({ etiqueta, accesibilidad = etiqueta, alPulsar, variante = "principal", deshabilitado = false, seleccionado, icono }: PropsBoton) {
  const { colores } = usarTema();
  const principal = variante === "principal" && !seleccionado;
  const fondo = deshabilitado ? colores.seleccionado : principal ? colores.primario : colores.seleccionado;
  const color = deshabilitado ? colores.secundario : variante === "peligro" ? colores.error : principal ? colores.sobrePrimario : colores.texto;
  return (
    <Pressable
      accessibilityRole={seleccionado === undefined ? "button" : "radio"}
      accessibilityState={{ disabled: deshabilitado, checked: seleccionado }}
      accessibilityLabel={accesibilidad}
      disabled={deshabilitado}
      onPress={alPulsar}
      android_ripple={{ color: color + "30" }}
      style={{
        minHeight: medidas.zonaTactil, minWidth: medidas.zonaTactil, borderRadius: medidas.pildora, overflow: "hidden",
        paddingVertical: 10, paddingHorizontal: 20, justifyContent: "center", alignItems: "center", flexDirection: "row", gap: 8,
        backgroundColor: fondo, borderWidth: seleccionado ? 2 : 0, borderColor: colores.primario,
      }}
    >
      {icono !== undefined && <Icono nombre={icono} color={color} tamano={20} />}
      <Texto style={{ color, fontWeight: "600", textAlign: "center" }}>{etiqueta}</Texto>
    </Pressable>
  );
}

export function Tarjeta({ children }: { children: ReactNode }) {
  const { colores } = usarTema();
  return (
    <View style={{ backgroundColor: colores.superficie, borderRadius: medidas.radio, padding: 16, gap: medidas.espacio }}>
      {children}
    </View>
  );
}

export function CampoTexto({ etiqueta, ...props }: { etiqueta: string } & TextInputProps) {
  const { colores } = usarTema();
  const [enfocado, cambiarEnfocado] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Texto variante="secundario" style={{ fontSize: 14 }}>{etiqueta}</Texto>
      <TextInput
        accessibilityLabel={etiqueta}
        placeholderTextColor={colores.secundario}
        onFocus={() => { cambiarEnfocado(true); }}
        onBlur={() => { cambiarEnfocado(false); }}
        {...props}
        style={[{
          minHeight: medidas.zonaTactil, borderRadius: medidas.radio, borderWidth: enfocado ? 2 : 0, borderColor: colores.primario,
          paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: colores.texto, backgroundColor: colores.seleccionado,
        }, props.style]}
      />
    </View>
  );
}

export function FilaAjuste({ titulo, descripcion, derecha, alPulsar }: {
  titulo: string; descripcion?: string; derecha?: ReactNode; alPulsar?: () => void;
}) {
  const { colores } = usarTema();
  return (
    <Pressable
      accessibilityRole={alPulsar === undefined ? undefined : "button"}
      accessible={alPulsar !== undefined}
      disabled={alPulsar === undefined}
      onPress={alPulsar}
      android_ripple={{ color: colores.texto + "15" }}
      style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: medidas.espacio, paddingVertical: 8 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Texto>{titulo}</Texto>
        {descripcion !== undefined && <Texto variante="secundario" style={{ fontSize: 14 }}>{descripcion}</Texto>}
      </View>
      {derecha}
    </Pressable>
  );
}

export function InterruptorAjuste({ titulo, descripcion, valor, alCambiar, deshabilitado }: {
  titulo: string; descripcion?: string; valor: boolean; alCambiar: (valor: boolean) => void; deshabilitado?: boolean;
}) {
  const { colores } = usarTema();
  return (
    <FilaAjuste titulo={titulo} descripcion={descripcion} derecha={(
      <Switch accessibilityLabel={titulo} value={valor} onValueChange={alCambiar} disabled={deshabilitado}
        trackColor={{ false: colores.borde, true: colores.primario }} thumbColor="#FFFFFF" />
    )} />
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
