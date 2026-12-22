import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tiemposDeApagado, velocidades, type CapituloReproductor, type EstadoReproductor, type Reproductor } from "@/dominio/reproductor";
import { Boton, EstadoCargando, EstadoError, Texto } from "./componentes";
import { medidas } from "./paletas";
import { usarTema } from "./tema";

type Opcion = "capitulos" | "velocidad" | "apagado";

const separacion = 6;
const fila = { flexDirection: "row", flexWrap: "wrap", gap: separacion } as const;

function reloj(segundo: number) {
  const total = Math.floor(segundo);
  const minutos = Math.floor(total / 60);
  return `${minutos.toString()}:${(total % 60).toString().padStart(2, "0")}`;
}

function velocidadFormateada(velocidad: number) {
  return `${velocidad.toString().replace(".", ",")}×`;
}

const ListaDeParrafos = memo(function ListaDeParrafos({ parrafos, activo, disponible, alSaltar }: {
  parrafos: readonly string[];
  activo: number | null;
  disponible: boolean;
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
      contentInsetAdjustmentBehavior="automatic"
      onScrollToIndexFailed={({ averageItemLength, index }) => {
        if (reintentos.current >= 4) return;
        reintentos.current++;
        lista.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        clearTimeout(temporizador.current);
        temporizador.current = setTimeout(() => {
          lista.current?.scrollToIndex({ index, viewPosition: 0.22 });
        }, 100);
      }}
      ListEmptyComponent={<Texto variante="secundario" style={{ padding: 12 }}>El texto de este capítulo no está disponible en el teléfono.</Texto>}
      renderItem={({ item, index }) => {
        const seleccionado = index === activo;
        const texto = <Texto style={{ fontSize: 17, lineHeight: 28 }}>{item}</Texto>;
        return disponible ? (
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
            {texto}
          </Pressable>
        ) : <View style={{ paddingVertical: 8, paddingHorizontal: 14 }}>{texto}</View>;
      }}
    />
  );
});

function Controles({ estado, reproductor, indice, haySiguiente, elegirOpcion }: {
  estado: EstadoReproductor;
  reproductor: Reproductor;
  indice: number;
  haySiguiente: boolean;
  elegirOpcion: (opcion: Opcion) => void;
}) {
  const cargando = estado.estado === "cargando";
  const alternar = estado.estado === "reproduciendo" ? "Pausar" : "Reproducir";
  return (
    <>
      {estado.descargado && (
        <>
          <Texto variante="secundario" style={{ fontVariant: ["tabular-nums"] }}>{reloj(estado.segundo)} / {reloj(estado.duracion)}</Texto>
          <View style={fila}>
            <Boton etiqueta="−15 s" accesibilidad="Retroceder quince segundos" variante="secundario" alPulsar={() => { void reproductor.saltarSegundos(-15); }} />
            <Boton etiqueta={alternar} alPulsar={() => { void reproductor.alternar(); }} />
            <Boton etiqueta="+30 s" accesibilidad="Avanzar treinta segundos" variante="secundario" alPulsar={() => { void reproductor.saltarSegundos(30); }} />
          </View>
          <View style={fila}>
            <Boton etiqueta="Párrafo ant." accesibilidad="Párrafo anterior" variante="secundario" alPulsar={() => { void reproductor.saltarParrafo(-1); }} />
            <Boton etiqueta="Párrafo sig." accesibilidad="Párrafo siguiente" variante="secundario" alPulsar={() => { void reproductor.saltarParrafo(1); }} />
          </View>
        </>
      )}
      <View style={fila}>
        <Boton etiqueta="Capítulo ant." accesibilidad="Capítulo anterior" variante="secundario" deshabilitado={cargando || indice <= 0}
          alPulsar={() => { void reproductor.saltarCapitulo(-1); }} />
        <Boton etiqueta="Capítulo sig." accesibilidad="Capítulo siguiente" variante="secundario" deshabilitado={cargando || !haySiguiente}
          alPulsar={() => { void reproductor.saltarCapitulo(1); }} />
      </View>
      {estado.descargado && (
        <View style={fila}>
          <Boton etiqueta={velocidadFormateada(estado.velocidad)} accesibilidad={`Velocidad: ${velocidadFormateada(estado.velocidad)}`}
            variante="secundario" alPulsar={() => { elegirOpcion("velocidad"); }} />
          <Boton etiqueta={estado.minutosDeApagado === null ? "Apagado" : `Apagado: ${estado.minutosDeApagado.toString()} min`}
            accesibilidad={estado.minutosDeApagado === null ? "Contador de apagado, desactivado" : `Contador de apagado: ${estado.minutosDeApagado.toString()} minutos`}
            variante="secundario" alPulsar={() => { elegirOpcion("apagado"); }} />
        </View>
      )}
    </>
  );
}

const nombresDeOpciones = new Map<Opcion, string>([
  ["capitulos", "Elegir capítulo"], ["velocidad", "Velocidad de reproducción"], ["apagado", "Contador de apagado"],
]);

function OpcionesDeEscucha({ opcion, estado, capitulos, reproductor, cerrar }: {
  opcion: Opcion;
  estado: EstadoReproductor;
  capitulos: readonly CapituloReproductor[];
  reproductor: Reproductor;
  cerrar: () => void;
}) {
  const contenido = { padding: 12, gap: separacion };
  const elegir = (resultado: Promise<void>) => { void resultado; cerrar(); };
  if (opcion === "capitulos") return (
    <FlatList
      data={capitulos}
      keyExtractor={(capitulo) => capitulo.id}
      contentContainerStyle={contenido}
      renderItem={({ item }) => <Boton etiqueta={item.titulo} seleccionado={estado.capitulo.id === item.id}
        alPulsar={() => { elegir(reproductor.irACapitulo(item.id)); }} />}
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

export function ReproductorEnPantalla({ titulo, capitulos, reproductor, irADescargar }: {
  titulo: string;
  capitulos: readonly CapituloReproductor[];
  reproductor: Reproductor;
  irADescargar: (id: string) => void;
}) {
  const estado = useSyncExternalStore(reproductor.suscribir, reproductor.leer);
  const { colores } = usarTema();
  const { bottom, left, right } = useSafeAreaInsets();
  const [opcion, elegirOpcion] = useState<Opcion | null>(null);
  const indice = capitulos.findIndex((capitulo) => capitulo.id === estado.capitulo.id);
  const apagarEn = estado.apagarEn;
  useEffect(() => {
    if (apagarEn === null) return;
    const tiempo = setTimeout(() => { void reproductor.revisarApagado(); }, Math.max(0, apagarEn - Date.now()));
    return () => { clearTimeout(tiempo); };
  }, [apagarEn, reproductor]);
  return (
    <View style={{ flex: 1, paddingBottom: bottom, paddingLeft: left, paddingRight: right, backgroundColor: colores.fondo }}>
      {opcion !== null ? (
        <>
          <View style={{ padding: 12, gap: separacion }}>
            <Texto variante="titulo">{nombresDeOpciones.get(opcion)}</Texto>
            <Boton etiqueta="Volver a la lectura" variante="secundario" alPulsar={() => { elegirOpcion(null); }} />
          </View>
          <OpcionesDeEscucha {...{ opcion, estado, capitulos, reproductor }} cerrar={() => { elegirOpcion(null); }} />
        </>
      ) : (
        <>
          <View style={{ padding: 12, gap: separacion }}>
            <Texto variante="titulo" numberOfLines={2}>{titulo}</Texto>
            <View style={{ flexDirection: "row", alignItems: "center", gap: separacion }}>
              <Texto variante="secundario" numberOfLines={2} style={{ flex: 1 }}>{estado.capitulo.titulo}</Texto>
              <Boton etiqueta="Capítulos" accesibilidad={`Elegir capítulo. Capítulo actual: ${estado.capitulo.titulo}`}
                variante="secundario" deshabilitado={estado.estado === "cargando"} alPulsar={() => { elegirOpcion("capitulos"); }} />
            </View>
          </View>
          <ListaDeParrafos key={estado.capitulo.id} parrafos={estado.capitulo.parrafos} activo={estado.parrafoActivo}
            disponible={estado.descargado} alSaltar={reproductor.irAParrafo} />
          <ScrollView style={{ flexGrow: 0, maxHeight: "53%", borderTopWidth: 1, borderColor: colores.borde, backgroundColor: colores.superficie }}
            contentContainerStyle={{ padding: 12, gap: separacion }}>
            {estado.aviso && <Texto accessibilityLiveRegion="polite">{estado.aviso}</Texto>}
            {estado.error && <EstadoError mensaje={estado.error} reintentar={() => { void reproductor.abrir(); }} />}
            {estado.estado === "cargando" && <EstadoCargando mensaje="Preparando el capítulo…" />}
            {!estado.descargado && estado.estado !== "cargando" && (
              <>
                {!estado.aviso && !estado.error && <Texto variante="secundario">Este capítulo todavía no está descargado.</Texto>}
                <Boton etiqueta="Ir a descargar" alPulsar={() => { irADescargar(estado.capitulo.id); }} />
              </>
            )}
            <Controles {...{ estado, reproductor, indice, elegirOpcion }} haySiguiente={indice < capitulos.length - 1} />
          </ScrollView>
        </>
      )}
    </View>
  );
}
