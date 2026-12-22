import { useEffect, useRef, useState } from "react";
import { Animated, Image, Modal, Pressable, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { entradasMenu, type RutaMenu } from "../dominio/menu";
import { inicialDelNombre, type Perfil } from "../dominio/perfil";
import { Texto } from "./componentes";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

export function BotonMenu({ alPulsar }: { alPulsar: () => void }) {
  const { colores } = usarTema();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Abrir menú" onPress={alPulsar}
      style={{ width: medidas.zonaTactil, height: medidas.zonaTactil, justifyContent: "center", alignItems: "center", gap: 5 }}>
      {[0, 1, 2].map((barra) => <View key={barra} style={{ width: 22, height: 2.5, borderRadius: 2, backgroundColor: colores.texto }} />)}
    </Pressable>
  );
}

export function BotonAnadir({ alPulsar }: { alPulsar: () => void }) {
  const { colores } = usarTema();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Añadir libro" onPress={alPulsar}
      style={{ width: medidas.zonaTactil, height: medidas.zonaTactil, justifyContent: "center", alignItems: "center" }}>
      <Texto style={{ color: colores.primario, fontSize: 32, lineHeight: 36, fontWeight: "500" }}>+</Texto>
    </Pressable>
  );
}

export function FotoPerfil({ perfil, tamano }: { perfil: Perfil | null; tamano: number }) {
  const { colores } = usarTema();
  const forma = { width: tamano, height: tamano, borderRadius: tamano / 2 } as const;
  if (perfil?.foto) return <Image accessible={false} source={{ uri: perfil.foto }} style={forma} />;
  return (
    <View accessible={false} style={[forma, { backgroundColor: colores.primario, alignItems: "center", justifyContent: "center" }]}>
      <Texto style={{ color: colores.sobrePrimario, fontSize: tamano / 2, fontWeight: "700" }}>
        {inicialDelNombre(perfil?.nombre ?? "")}
      </Texto>
    </View>
  );
}

interface PropsMenu {
  abierto: boolean;
  perfil: Perfil | null;
  alCerrar: () => void;
  alElegir: (ruta: RutaMenu) => void;
  alAbrirPerfil: () => void;
  alSalir: () => void;
}

export function MenuLateral({ abierto, perfil, alCerrar, alElegir, alAbrirPerfil, alSalir }: PropsMenu) {
  const { colores } = usarTema();
  const { width } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const ancho = Math.min(320, width * 0.82);
  const progreso = useRef(new Animated.Value(0)).current;
  const [montado, cambiarMontado] = useState(false);

  useEffect(() => {
    if (abierto) cambiarMontado(true);
    Animated.timing(progreso, { toValue: abierto ? 1 : 0, duration: 220, useNativeDriver: true }).start(({ finished }) => {
      if (finished && !abierto) cambiarMontado(false);
    });
  }, [abierto, progreso]);

  return (
    <Modal transparent visible={montado} animationType="none" statusBarTranslucent onRequestClose={alCerrar}>
      <View style={{ flex: 1 }}>
        <Animated.View style={{ ...fondoCompleto, backgroundColor: "#000000", opacity: progreso.interpolate({ inputRange: [0, 1], outputRange: [0, 0.5] }) }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar menú" style={{ flex: 1 }} onPress={alCerrar} />
        </Animated.View>
        <Animated.View accessibilityViewIsModal style={{
          width: ancho, height: "100%", backgroundColor: colores.superficie, paddingTop: top + medidas.margen, paddingBottom: bottom + medidas.margen,
          transform: [{ translateX: progreso.interpolate({ inputRange: [0, 1], outputRange: [-ancho, 0] }) }],
        }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Perfil de ${perfil?.nombre ?? "Lector"}`} onPress={alAbrirPerfil}
            android_ripple={{ color: colores.texto + "20" }}
            style={{ paddingHorizontal: medidas.margen, gap: 12, paddingBottom: medidas.margen, minHeight: medidas.zonaTactil }}>
            <FotoPerfil perfil={perfil} tamano={72} />
            <Texto variante="titulo" numberOfLines={1}>{perfil?.nombre ?? "Lector"}</Texto>
            <Texto variante="secundario">Ver perfil</Texto>
          </Pressable>
          {entradasMenu.map((entrada) => (
            <Pressable key={entrada.ruta} accessibilityRole="button" accessibilityLabel={entrada.etiqueta}
              accessibilityState={{ selected: entrada.ruta === "/" }} android_ripple={{ color: colores.texto + "20" }}
              style={{ minHeight: 56, justifyContent: "center", paddingHorizontal: medidas.margen,
                backgroundColor: entrada.ruta === "/" ? colores.seleccionado : undefined }}
              onPress={() => { alElegir(entrada.ruta); }}>
              <Texto style={{ fontWeight: entrada.ruta === "/" ? "700" : "400" }}>{entrada.etiqueta}</Texto>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          <Pressable accessibilityRole="button" accessibilityLabel="Salir" android_ripple={{ color: colores.texto + "20" }}
            style={{ minHeight: 56, justifyContent: "center", paddingHorizontal: medidas.margen, borderTopWidth: 1, borderColor: colores.borde }}
            onPress={alSalir}>
            <Texto style={{ color: colores.error, fontWeight: "700" }}>Salir</Texto>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const fondoCompleto = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;
