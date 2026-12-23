import { memo, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { describirTiempo } from "@/dominio/linea-de-tiempo";
import { tiemposDeApagado, velocidades, type EstadoReproductor, type Reproductor } from "@/dominio/reproductor";
import { BarraDeProgreso } from "./barra-progreso";
import { Boton, BotonIcono, EstadoCargando, EstadoError, Icono, Tarjeta, Texto, type NombreIcono } from "./componentes";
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
  const { width } = useWindowDimensions();
  const ancho = Math.min(width * 0.6, 280);
  const medida = { width: ancho, height: ancho * 1.4, borderRadius: medidas.radio };
  if (uri !== null) {
    return <Image source={{ uri }} accessibilityIgnoresInvertColors accessible={false} style={[medida, { alignSelf: "center" }]} />;
  }
  return (
    <View accessible={false} style={[medida, { alignSelf: "center", padding: 16, justifyContent: "center", backgroundColor: colores.seleccionado }]}>
      <Texto numberOfLines={6} style={{ fontSize: 20, fontWeight: "700", textAlign: "center" }}>{titulo}</Texto>
    </View>
  );
}

function Cabecera({ titulo, portadaUri, parte }: { titulo: string; portadaUri: string | null; parte: string }) {
  return (
    <View style={{ gap: medidas.espacio, paddingBottom: medidas.espacio }}>
      <Portada titulo={titulo} uri={portadaUri} />
      <View style={{ gap: 4, alignItems: "center" }}>
        <Texto variante="titulo" numberOfLines={2} style={{ textAlign: "center" }}>{titulo}</Texto>
        {parte !== "" && <Texto variante="secundario" numberOfLines={2} style={{ textAlign: "center" }}>{parte}</Texto>}
      </View>
    </View>
  );
}

const TAMANO_VENTANA = 100;
const AMPLIACION = 60;
const PARRAFOS_PREVIOS = 20;
const ESPERA_RETORNO = 6000;

const ListaDeParrafos = memo(function ListaDeParrafos({ parrafos, activo, alSaltar, cabecera }: {
  parrafos: readonly string[];
  cabecera: ReactNode;
  activo: number | null;
  alSaltar: (indice: number) => Promise<void>;
}) {
  const { colores } = usarTema();
  const lista = useRef<FlatList<string>>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reintentos = useRef(0);
  const pendiente = useRef(true);
  const retorno = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inicioInicial = Math.max(0, (activo ?? 0) - PARRAFOS_PREVIOS);
  const [base, cambiarBase] = useState(inicioInicial);
  const [fin, cambiarFin] = useState(inicioInicial + TAMANO_VENTANA);
  const posicion = useRef({ activo, base });
  posicion.current = { activo, base };
  useEffect(() => {
    if (activo === null || activo >= parrafos.length) return;
    if (activo < base || activo >= fin) {
      const nuevaBase = Math.max(0, activo - PARRAFOS_PREVIOS);
      cambiarBase(nuevaBase);
      cambiarFin(nuevaBase + TAMANO_VENTANA);
    }
  }, [activo, base, fin, parrafos.length]);
  useEffect(() => {
    reintentos.current = 0;
    pendiente.current = true;
    if (activo !== null && activo >= base && activo < Math.min(fin, parrafos.length)) {
      temporizador.current = setTimeout(() => {
        lista.current?.scrollToIndex({ index: activo - base, viewPosition: 0.22 });
      }, 250);
    }
    return () => { clearTimeout(temporizador.current); };
  }, [activo, base, fin, parrafos.length]);
  useEffect(() => () => { clearTimeout(retorno.current); }, []);
  const programarRetorno = () => {
    clearTimeout(retorno.current);
    retorno.current = setTimeout(() => {
      const { activo: actual, base: inicio } = posicion.current;
      if (actual !== null && actual >= inicio) lista.current?.scrollToIndex({ index: actual - inicio, viewPosition: 0.22 });
    }, ESPERA_RETORNO);
  };
  const visibles = parrafos.slice(base, fin);
  return (
    <FlatList
      ref={lista}
      data={visibles}
      extraData={activo}
      keyExtractor={(_texto, indice) => (indice + base).toString()}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: medidas.margen, paddingTop: medidas.espacio, paddingBottom: 12, gap: separacion }}
      initialNumToRender={TAMANO_VENTANA}
      windowSize={11}
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      onScrollBeginDrag={() => { clearTimeout(retorno.current); }}
      onScrollEndDrag={programarRetorno}
      onMomentumScrollEnd={programarRetorno}
      onContentSizeChange={() => {
        if (!pendiente.current || activo === null || activo < base || activo >= fin) return;
        pendiente.current = false;
        clearTimeout(temporizador.current);
        temporizador.current = setTimeout(() => {
          lista.current?.scrollToIndex({ index: activo - base, viewPosition: 0.22 });
        }, 60);
      }}
      onEndReached={() => { if (fin < parrafos.length) cambiarFin(Math.min(parrafos.length, fin + AMPLIACION)); }}
      onEndReachedThreshold={1}
      onStartReached={() => { if (base > 0) cambiarBase(Math.max(0, base - AMPLIACION)); }}
      onStartReachedThreshold={1}
      onScrollToIndexFailed={({ averageItemLength, index }) => {
        if (reintentos.current >= 10) return;
        reintentos.current++;
        lista.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        clearTimeout(temporizador.current);
        temporizador.current = setTimeout(() => {
          lista.current?.scrollToIndex({ index, viewPosition: 0.22 });
        }, 120);
      }}
      ListHeaderComponent={<>{cabecera}</>}
      ListEmptyComponent={<Tarjeta><Texto variante="secundario">El texto de esta parte no está disponible en el teléfono.</Texto></Tarjeta>}
      renderItem={({ item, index: relativo }) => {
        const index = relativo + base;
        const seleccionado = index === activo;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: seleccionado }}
            accessibilityHint="Salta al comienzo del párrafo"
            onPress={() => { void alSaltar(index); }}
            android_ripple={{ color: colores.texto + "20" }}
            style={{
              minHeight: medidas.zonaTactil, justifyContent: "center", borderRadius: medidas.radio,
              paddingVertical: 12, paddingHorizontal: 16,
              backgroundColor: seleccionado ? colores.seleccionado : colores.superficie,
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
  return <EstadoCargando mensaje={mensaje} />;
}

function Chip({ icono, etiqueta, accesibilidad, alPulsar, deshabilitado = false }: {
  icono?: NombreIcono; etiqueta?: string; accesibilidad: string; alPulsar: () => void; deshabilitado?: boolean;
}) {
  const { colores } = usarTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accesibilidad}
      accessibilityState={{ disabled: deshabilitado }}
      disabled={deshabilitado}
      onPress={alPulsar}
      android_ripple={{ color: colores.texto + "20" }}
      style={{
        minHeight: medidas.zonaTactil, minWidth: medidas.zonaTactil, borderRadius: medidas.pildora, overflow: "hidden",
        paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
        backgroundColor: colores.seleccionado, opacity: deshabilitado ? 0.5 : 1,
      }}
    >
      {icono !== undefined && <Icono nombre={icono} tamano={20} />}
      {etiqueta !== undefined && <Texto style={{ fontWeight: "600", fontSize: 15 }}>{etiqueta}</Texto>}
    </Pressable>
  );
}

function BotonSalto({ icono, numero, etiqueta, alPulsar }: { icono: NombreIcono; numero: string; etiqueta: string; alPulsar: () => void }) {
  const { colores } = usarTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      onPress={alPulsar}
      android_ripple={{ color: colores.texto + "20" }}
      style={{ width: medidas.zonaTactil, height: medidas.zonaTactil, borderRadius: medidas.pildora, overflow: "hidden", alignItems: "center", justifyContent: "center" }}
    >
      <Icono nombre={icono} tamano={34} />
      <Texto accessible={false} style={{ position: "absolute", fontSize: 10, fontWeight: "700", marginTop: 2 }}>{numero}</Texto>
    </Pressable>
  );
}

function BotonReproducir({ sonando, ocupado, alPulsar }: { sonando: boolean; ocupado: boolean; alPulsar: () => void }) {
  const { colores } = usarTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sonando ? "Pausar" : "Reproducir"}
      accessibilityState={{ disabled: ocupado, busy: ocupado }}
      disabled={ocupado}
      onPress={alPulsar}
      android_ripple={{ color: colores.sobrePrimario + "30" }}
      style={{ width: 72, height: 72, borderRadius: medidas.pildora, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colores.primario }}
    >
      {ocupado
        ? <ActivityIndicator accessible={false} color={colores.sobrePrimario} />
        : <Icono nombre={sonando ? "pause" : "play-arrow"} tamano={40} color={colores.sobrePrimario} />}
    </Pressable>
  );
}

function Controles({ estado, reproductor, elegirOpcion, musica }: {
  estado: EstadoReproductor; reproductor: Reproductor; elegirOpcion: (opcion: Opcion) => void; musica?: ControlesDeMusica;
}) {
  const sonando = estado.estado === "reproduciendo" || (estado.quiereReproducir && (estado.estado === "generando" || estado.estado === "descargando"));
  const indice = estado.parte?.indice ?? 0;
  const ocupado = estado.estado === "cargando";
  const apagado = estado.minutosDeApagado;
  return (
    <>
      <View style={fila}>
        <BotonIcono icono="skip-previous" etiqueta="Parte anterior" deshabilitado={indice <= 0} alPulsar={() => { void reproductor.saltarParte(-1); }} />
        <BotonSalto icono="replay" numero="15" etiqueta="Retroceder quince segundos" alPulsar={() => { void reproductor.saltarSegundos(-15); }} />
        <BotonReproducir sonando={sonando} ocupado={ocupado} alPulsar={() => { void reproductor.alternar(); }} />
        <BotonSalto icono="refresh" numero="30" etiqueta="Avanzar treinta segundos" alPulsar={() => { void reproductor.saltarSegundos(30); }} />
        <BotonIcono icono="skip-next" etiqueta="Parte siguiente" deshabilitado={indice >= estado.linea.partes.length - 1}
          alPulsar={() => { void reproductor.saltarParte(1); }} />
      </View>
      <View style={fila}>
        <Chip etiqueta={velocidadFormateada(estado.velocidad)} accesibilidad={`Velocidad: ${velocidadFormateada(estado.velocidad)}`}
          alPulsar={() => { elegirOpcion("velocidad"); }} />
        <Chip icono="bedtime" etiqueta={apagado === null ? undefined : `${apagado.toString()} min`}
          accesibilidad={apagado === null ? "Temporizador de apagado, desactivado" : `Temporizador de apagado: ${apagado.toString()} minutos`}
          alPulsar={() => { elegirOpcion("apagado"); }} />
        <Chip icono="format-list-bulleted" accesibilidad={`Elegir parte. Parte actual: ${estado.parte?.titulo ?? "ninguna"}`}
          deshabilitado={estado.linea.partes.length === 0} alPulsar={() => { elegirOpcion("partes"); }} />
        {musica !== undefined && (
          <Chip icono={musica.fallo ? "music-off" : "music-note"}
            accesibilidad={musica.fallo ? "Música de fondo. No se pudo preparar la música" : "Música de fondo"}
            alPulsar={musica.abrir} />
        )}
      </View>
    </>
  );
}

const nombresDeOpciones = new Map<Opcion, string>([
  ["partes", "Elegir parte"], ["velocidad", "Velocidad de reproducción"], ["apagado", "Temporizador de apagado"],
]);

function OpcionesDeEscucha({ opcion, estado, reproductor, cerrar }: {
  opcion: Opcion; estado: EstadoReproductor; reproductor: Reproductor; cerrar: () => void;
}) {
  const contenido = { padding: medidas.margen, gap: separacion };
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

export interface ControlesDeMusica {
  fallo: boolean;
  abrir: () => void;
}

export function ReproductorEnPantalla({ titulo, portadaUri, reproductor, musica }: {
  titulo: string;
  portadaUri: string | null;
  reproductor: Reproductor;
  musica?: ControlesDeMusica;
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
  const cerrar = () => { elegirOpcion(null); };
  return (
    <View style={{ flex: 1, paddingLeft: left, paddingRight: right, backgroundColor: colores.fondo }}>
      <ListaDeParrafos key={estado.parte?.capituloId ?? "ninguna"} parrafos={estado.parrafos} activo={estado.parrafoActivo}
        alSaltar={reproductor.irAParrafo}
        cabecera={<Cabecera titulo={titulo} portadaUri={portadaUri} parte={estado.parte?.titulo ?? ""} />} />
      <ScrollView style={{ flexGrow: 0, maxHeight: "55%", backgroundColor: colores.superficie, borderTopLeftRadius: medidas.radio, borderTopRightRadius: medidas.radio }}
        contentContainerStyle={{ paddingHorizontal: medidas.margen, paddingTop: 8, paddingBottom: 12 + bottom, gap: separacion }}>
        {estado.aviso !== null && <Texto accessibilityLiveRegion="polite">{estado.aviso}</Texto>}
        {estado.error !== null && <EstadoError mensaje={estado.error} reintentar={() => { void reproductor.reintentar(); }} />}
        {espera && <EstadoDeEspera estado={estado} />}
        <BarraDeProgreso linea={estado.linea} posicion={estado.posicion} alSaltar={(segundo) => { void reproductor.saltarA(segundo); }} />
        <Controles {...{ estado, reproductor, elegirOpcion, musica }} />
      </ScrollView>
      <Modal visible={opcion !== null} transparent animationType="slide" onRequestClose={cerrar}>
        <Pressable accessibilityLabel="Cerrar" accessibilityRole="button" onPress={cerrar} style={{ flex: 1, backgroundColor: "#00000066" }} />
        <View style={{
          maxHeight: "70%", backgroundColor: colores.superficie, borderTopLeftRadius: medidas.radio, borderTopRightRadius: medidas.radio,
          paddingBottom: bottom,
        }}>
          {opcion !== null && (
            <>
              <View style={{ padding: medidas.margen, paddingBottom: 0 }}>
                <Texto variante="titulo">{nombresDeOpciones.get(opcion)}</Texto>
              </View>
              <OpcionesDeEscucha {...{ opcion, estado, reproductor, cerrar }} />
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}
