import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FlatList, Image, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { describirTiempo } from "@/dominio/linea-de-tiempo";
import { tiemposDeApagado, velocidades, type EstadoReproductor, type Reproductor } from "@/dominio/reproductor";
import { BarraDeProgreso } from "./barra-progreso";
import { Boton, EstadoError, Texto } from "./componentes";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

type Opcion = "partes" | "velocidad" | "apagado";

const separacion = 8;
const fila = { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: separacion } as const;

function velocidadFormateada(velocidad: number) {
  return `${velocidad.toString().replace(".", ",")}×`;
}

function Portada({ titulo, uri }: { titulo: string; uri: string | null }) {
  const { colores } = usarTema();
  const tamano = 72;
  if (uri !== null) {
    return <Image source={{ uri }} accessibilityIgnoresInvertColors accessible={false} style={{ width: tamano, height: tamano * 1.4, borderRadius: 8 }} />;
  }
  return (
    <View accessible={false} style={{
      width: tamano, height: tamano * 1.4, borderRadius: 8, padding: 6, justifyContent: "center",
      backgroundColor: colores.seleccionado, borderWidth: 1, borderColor: colores.borde,
    }}>
      <Texto numberOfLines={4} style={{ fontSize: 11, fontWeight: "700", textAlign: "center" }}>{titulo}</Texto>
    </View>
  );
}

const ListaDeParrafos = memo(function ListaDeParrafos({ parrafos, activo, alSaltar }: {
  parrafos: readonly string[];
  activo: number | null;
  alSaltar: (indice: number) => Promise<void>;
}) {
  const { colores } = usarTema();
  const lista = useRef<FlatList<string>>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reintentos = useRef(0);
  useEffect(() => {
    reintentos.current = 0;
    if (activo !== null && activo < parrafos.length) {
      temporizador.current = setTimeout(() => {
        lista.current?.scrollToIndex({ index: activo, viewPosition: 0.22 });
      }, 0);
    }
    return () => { clearTimeout(temporizador.current); };
  }, [activo, parrafos.length]);
  return (
    <FlatList
      ref={lista}
      data={parrafos}
      extraData={activo}
      keyExtractor={(_texto, indice) => indice.toString()}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 12, gap: 3 }}
      initialNumToRender={12}
      windowSize={9}
      onScrollToIndexFailed={({ averageItemLength, index }) => {
        if (reintentos.current >= 4) return;
        reintentos.current++;
        lista.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        clearTimeout(temporizador.current);
        temporizador.current = setTimeout(() => {
          lista.current?.scrollToIndex({ index, viewPosition: 0.22 });
        }, 100);
      }}
      ListEmptyComponent={<Texto variante="secundario" style={{ padding: 12 }}>El texto de esta parte no está disponible en el teléfono.</Texto>}
      renderItem={({ item, index }) => {
        const seleccionado = index === activo;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: seleccionado }}
            accessibilityHint="Salta al comienzo del párrafo"
            onPress={() => { void alSaltar(index); }}
            android_ripple={{ color: colores.borde }}
            style={{
              minHeight: medidas.zonaTactil, justifyContent: "center", borderRadius: medidas.radio,
              paddingVertical: 8, paddingHorizontal: 11, borderLeftWidth: 3,
              borderLeftColor: seleccionado ? colores.primario : colores.fondo,
              backgroundColor: seleccionado ? colores.seleccionado : colores.fondo,
            }}
          >
            <Texto style={{ fontSize: 17, lineHeight: 28 }}>{item}</Texto>
          </Pressable>
        );
      }}
    />
  );
});

function EstadoDeEspera({ estado }: { estado: EstadoReproductor }) {
  const duracion = estado.tramo === null ? "" : describirTiempo(estado.tramo.duracion);
  const mensaje = estado.estado === "generando"
    ? `Generando el audio de este tramo (unos ${duracion} de lectura). Empezará solo cuando esté listo.`
    : "Descargando el audio de este tramo. Empezará solo cuando termine.";
  return <Texto accessibilityLiveRegion="polite" variante="secundario">{mensaje}</Texto>;
}

function Controles({ estado, reproductor, elegirOpcion }: {
  estado: EstadoReproductor; reproductor: Reproductor; elegirOpcion: (opcion: Opcion) => void;
}) {
  const sonando = estado.estado === "reproduciendo" || (estado.quiereReproducir && (estado.estado === "generando" || estado.estado === "descargando"));
  const etiqueta = sonando ? "Pausar" : "Reproducir";
  const indice = estado.parte?.indice ?? 0;
  const ocupado = estado.estado === "cargando";
  return (
    <>
      <View style={fila}>
        <Boton etiqueta="−15 s" accesibilidad="Retroceder quince segundos" variante="secundario" alPulsar={() => { void reproductor.saltarSegundos(-15); }} />
        <Boton etiqueta="Párr. ‹" accesibilidad="Párrafo anterior" variante="secundario" alPulsar={() => { void reproductor.saltarParrafo(-1); }} />
        <Boton etiqueta={etiqueta} deshabilitado={ocupado} alPulsar={() => { void reproductor.alternar(); }} />
        <Boton etiqueta="Párr. ›" accesibilidad="Párrafo siguiente" variante="secundario" alPulsar={() => { void reproductor.saltarParrafo(1); }} />
        <Boton etiqueta="+30 s" accesibilidad="Avanzar treinta segundos" variante="secundario" alPulsar={() => { void reproductor.saltarSegundos(30); }} />
      </View>
      <View style={fila}>
        <Boton etiqueta="Parte ant." accesibilidad="Parte anterior" variante="secundario" deshabilitado={indice <= 0}
          alPulsar={() => { void reproductor.saltarParte(-1); }} />
        <Boton etiqueta="Parte sig." accesibilidad="Parte siguiente" variante="secundario" deshabilitado={indice >= estado.linea.partes.length - 1}
          alPulsar={() => { void reproductor.saltarParte(1); }} />
        <Boton etiqueta={velocidadFormateada(estado.velocidad)} accesibilidad={`Velocidad: ${velocidadFormateada(estado.velocidad)}`}
          variante="secundario" alPulsar={() => { elegirOpcion("velocidad"); }} />
        <Boton etiqueta={estado.minutosDeApagado === null ? "Apagado" : `${estado.minutosDeApagado.toString()} min`}
          accesibilidad={estado.minutosDeApagado === null ? "Contador de apagado, desactivado" : `Contador de apagado: ${estado.minutosDeApagado.toString()} minutos`}
          variante="secundario" alPulsar={() => { elegirOpcion("apagado"); }} />
      </View>
    </>
  );
}

const nombresDeOpciones = new Map<Opcion, string>([
  ["partes", "Elegir parte"], ["velocidad", "Velocidad de reproducción"], ["apagado", "Contador de apagado"],
]);

function OpcionesDeEscucha({ opcion, estado, reproductor, cerrar }: {
  opcion: Opcion; estado: EstadoReproductor; reproductor: Reproductor; cerrar: () => void;
}) {
  const contenido = { padding: 12, gap: separacion };
  const elegir = (resultado: Promise<void>) => { void resultado; cerrar(); };
  if (opcion === "partes") return (
    <FlatList
      data={estado.linea.partes}
      keyExtractor={(parte) => parte.capituloId}
      contentContainerStyle={contenido}
      renderItem={({ item }) => <Boton etiqueta={item.titulo} seleccionado={estado.parte?.capituloId === item.capituloId}
        alPulsar={() => { elegir(reproductor.irAParte(item.capituloId)); }} />}
    />
  );
  return (
    <ScrollView contentContainerStyle={contenido}>
      {opcion === "velocidad"
        ? velocidades.map((velocidad) => <Boton key={velocidad} etiqueta={velocidadFormateada(velocidad)}
          seleccionado={estado.velocidad === velocidad} alPulsar={() => { elegir(reproductor.cambiarVelocidad(velocidad)); }} />)
        : [null, ...tiemposDeApagado].map((minutos) => (
          <Boton key={minutos ?? "no"} etiqueta={minutos === null ? "Desactivado" : `${minutos.toString()} minutos`}
            seleccionado={estado.minutosDeApagado === minutos} alPulsar={() => { elegir(reproductor.programarApagado(minutos)); }} />
        ))}
    </ScrollView>
  );
}

export function ReproductorEnPantalla({ titulo, portadaUri, reproductor }: {
  titulo: string;
  portadaUri: string | null;
  reproductor: Reproductor;
}) {
  const estado = useSyncExternalStore(reproductor.suscribir, reproductor.leer);
  const { colores } = usarTema();
  const { bottom, left, right } = useSafeAreaInsets();
  const [opcion, elegirOpcion] = useState<Opcion | null>(null);
  const apagarEn = estado.apagarEn;
  useEffect(() => {
    if (apagarEn === null) return;
    const tiempo = setTimeout(() => { void reproductor.revisarApagado(); }, Math.max(0, apagarEn - Date.now()));
    return () => { clearTimeout(tiempo); };
  }, [apagarEn, reproductor]);
  const espera = estado.estado === "generando" || estado.estado === "descargando";
  return (
    <View style={{ flex: 1, paddingBottom: bottom, paddingLeft: left, paddingRight: right, backgroundColor: colores.fondo }}>
      {opcion !== null ? (
        <>
          <View style={{ padding: 12, gap: separacion }}>
            <Texto variante="titulo">{nombresDeOpciones.get(opcion)}</Texto>
            <Boton etiqueta="Volver a la lectura" variante="secundario" alPulsar={() => { elegirOpcion(null); }} />
          </View>
          <OpcionesDeEscucha {...{ opcion, estado, reproductor }} cerrar={() => { elegirOpcion(null); }} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", padding: 12, gap: 12, alignItems: "center" }}>
            <Portada titulo={titulo} uri={portadaUri} />
            <View style={{ flex: 1, gap: 4 }}>
              <Texto variante="titulo" numberOfLines={2}>{titulo}</Texto>
              <Texto variante="secundario" numberOfLines={2}>{estado.parte?.titulo ?? ""}</Texto>
              <Boton etiqueta="Partes" accesibilidad={`Elegir parte. Parte actual: ${estado.parte?.titulo ?? "ninguna"}`}
                variante="secundario" deshabilitado={estado.linea.partes.length === 0} alPulsar={() => { elegirOpcion("partes"); }} />
            </View>
          </View>
          <ListaDeParrafos key={estado.parte?.capituloId ?? "ninguna"} parrafos={estado.parrafos} activo={estado.parrafoActivo}
            alSaltar={reproductor.irAParrafo} />
          <ScrollView style={{ flexGrow: 0, maxHeight: "50%", borderTopWidth: 1, borderColor: colores.borde, backgroundColor: colores.superficie }}
            contentContainerStyle={{ padding: 12, gap: separacion }}>
            <BarraDeProgreso linea={estado.linea} posicion={estado.posicion} alSaltar={(segundo) => { void reproductor.saltarA(segundo); }} />
            {estado.aviso !== null && <Texto accessibilityLiveRegion="polite">{estado.aviso}</Texto>}
            {estado.error !== null && <EstadoError mensaje={estado.error} reintentar={() => { void reproductor.reintentar(); }} />}
            {espera && <EstadoDeEspera estado={estado} />}
            <Controles {...{ estado, reproductor, elegirOpcion }} />
          </ScrollView>
        </>
      )}
    </View>
  );
}
