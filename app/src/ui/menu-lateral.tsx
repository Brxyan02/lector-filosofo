import { useEffect, useRef, useState } from "react";
import { Animated, Image, Modal, Pressable, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { entradasMenu, type RutaMenu } from "../dominio/menu";
import { inicialDelNombre, type Perfil } from "../dominio/perfil";
import { BotonIcono, Icono, Texto, type NombreIcono } from "./componentes";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

export function BotonMenu({ alPulsar }: { alPulsar: () => void }) {
  return <BotonIcono icono="menu" etiqueta="Abrir menú" alPulsar={alPulsar} />;
}

export function BotonAnadir({ alPulsar }: { alPulsar: () => void }) {
  return <BotonIcono icono="add" etiqueta="Añadir libro" alPulsar={alPulsar} />;
}

const iconosMenu: Record<RutaMenu, NombreIcono> = {
  "/": "local-library", "/ajustes": "settings", "/perfil": "person", "/anadir": "add",
};

function FilaMenu({ icono, etiqueta, activa = false, peligro = false, alPulsar }: {
  icono: NombreIcono; etiqueta: string; activa?: boolean; peligro?: boolean; alPulsar: () => void;
}) {
  const { colores } = usarTema();
  const color = peligro ? colores.error : colores.texto;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={etiqueta} accessibilityState={{ selected: activa }}
      android_ripple={{ color: colores.texto + "20" }} onPress={alPulsar}
      style={{
        minHeight: 56, flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 16, marginHorizontal: 12,
        borderRadius: medidas.radio, overflow: "hidden", backgroundColor: activa ? colores.seleccionado : "transparent",
      }}>
      <Icono nombre={icono} color={activa ? colores.primario : color} />
      <Texto style={{ color, fontWeight: activa ? "700" : "500" }}>{etiqueta}</Texto>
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
            <FilaMenu key={entrada.ruta} icono={iconosMenu[entrada.ruta]} etiqueta={entrada.etiqueta} activa={entrada.ruta === "/"}
              alPulsar={() => { alElegir(entrada.ruta); }} />
          ))}
          <View style={{ flex: 1 }} />
          <FilaMenu icono="logout" etiqueta="Salir" peligro alPulsar={alSalir} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const fondoCompleto = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;
