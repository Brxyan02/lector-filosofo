import { useEffect, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import type { Cancion } from "@lector/contratos";
import type { ControlDeMusica } from "@/dominio/control-musica";
import { describirTiempo } from "@/dominio/linea-de-tiempo";
import { Boton, EstadoCargando, Icono, Texto } from "./componentes";
import { Dialogo, VentanaFlotante } from "./hojas";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

function FilaDeOpcion({ titulo, descripcion, seleccionada, icono, deshabilitada, alPulsar, accion }: {
  titulo: string;
  descripcion?: string;
  seleccionada: boolean;
  icono: "music-off" | "music-note";
  deshabilitada: boolean;
  alPulsar: () => void;
  accion?: { etiqueta: string; alPulsar: () => void };
}) {
  const { colores } = usarTema();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderRadius: medidas.radio, backgroundColor: seleccionada ? colores.seleccionado : "transparent" }}>
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={descripcion === undefined ? titulo : `${titulo}, ${descripcion}`}
        accessibilityState={{ checked: seleccionada, disabled: deshabilitada }}
        disabled={deshabilitada}
        onPress={alPulsar}
        android_ripple={{ color: colores.texto + "15" }}
        style={{ flex: 1, minHeight: medidas.zonaTactil, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 6 }}
      >
        <Icono nombre={icono} color={seleccionada ? colores.primario : colores.texto} />
        <View style={{ flex: 1 }}>
          <Texto numberOfLines={1} style={{ fontWeight: seleccionada ? "700" : "400" }}>{titulo}</Texto>
          {descripcion !== undefined && <Texto variante="secundario" style={{ fontSize: 13 }}>{descripcion}</Texto>}
        </View>
        {seleccionada && <Icono nombre="check" color={colores.primario} />}
      </Pressable>
      {accion !== undefined && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accion.etiqueta}
          disabled={deshabilitada}
          onPress={accion.alPulsar}
          android_ripple={{ color: colores.texto + "15" }}
          style={{ width: medidas.zonaTactil, height: medidas.zonaTactil, alignItems: "center", justifyContent: "center", opacity: deshabilitada ? 0.5 : 1 }}
        >
          <Icono nombre="delete" color={colores.error} />
        </Pressable>
      )}
    </View>
  );
}

export function VentanaDeMusica({ visible, control, alCerrar }: { visible: boolean; control: ControlDeMusica; alCerrar: () => void }) {
  const { colores } = usarTema();
  const estado = useSyncExternalStore(control.suscribir, control.leer);
  const [porBorrar, cambiarPorBorrar] = useState<Cancion | null>(null);
  useEffect(() => {
    if (visible) void control.cargar();
  }, [visible, control]);
  const ocupado = estado.ocupado !== null;
  return (
    <>
      <VentanaFlotante visible={visible} titulo="Música de fondo" alCerrar={alCerrar}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Música de fondo" style={{ gap: 2 }}>
          <FilaDeOpcion titulo="Sin música" icono="music-off" seleccionada={estado.elegida === null} deshabilitada={ocupado}
            alPulsar={() => { void control.elegir(null); }} />
          {estado.canciones === null && <View style={{ padding: 12 }}><EstadoCargando mensaje="Cargando canciones…" /></View>}
          {estado.canciones?.map((cancion) => (
            <FilaDeOpcion key={cancion.id} titulo={cancion.nombre} descripcion={describirTiempo(cancion.duracion)} icono="music-note"
              seleccionada={estado.elegida?.id === cancion.id} deshabilitada={ocupado}
              alPulsar={() => { void control.elegir(cancion); }}
              accion={{ etiqueta: `Borrar la canción ${cancion.nombre}`, alPulsar: () => { cambiarPorBorrar(cancion); } }} />
          ))}
          {estado.canciones?.length === 0 && estado.error === null && (
            <Texto variante="secundario" style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
              Todavía no hay canciones en el servidor. Sube la primera.
            </Texto>
          )}
        </View>
        {estado.aviso !== null && (
          <Texto variante="secundario" accessibilityLiveRegion="polite" style={{ paddingHorizontal: 12, paddingVertical: 8 }}>{estado.aviso}</Texto>
        )}
        {estado.error !== null && (
          <Texto variante="error" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
            {estado.error}
          </Texto>
        )}
        {estado.ocupado === "subiendo" && (
          <View style={{ paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: medidas.espacio }}>
            <ActivityIndicator accessible={false} color={colores.primario} />
            <Texto accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>Subiendo la canción. Puede tardar un poco…</Texto>
          </View>
        )}
        <View style={{ padding: 8 }}>
          <Boton etiqueta="Subir canción" icono="file-upload" variante="secundario" deshabilitado={ocupado}
            accesibilidad="Subir canción. Elige un audio de hasta 50 MB" alPulsar={() => { void control.subir(); }} />
        </View>
      </VentanaFlotante>
      <Dialogo visible={porBorrar !== null} peligroso titulo="¿Borrar la canción?" etiquetaConfirmar="Borrar canción"
        mensaje={porBorrar === null ? "" : `Se borrará «${porBorrar.nombre}» del servidor y dejará de sonar en todos los libros que la usen.`}
        alCerrar={() => { cambiarPorBorrar(null); }}
        alConfirmar={() => {
          const cancion = porBorrar;
          cambiarPorBorrar(null);
          if (cancion !== null) void control.borrar(cancion);
        }} />
    </>
  );
}
