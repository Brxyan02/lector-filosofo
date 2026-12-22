import { useCallback, useRef, useState } from "react";
import type { AjustesLectura } from "@lector/contratos";
import { Alert, Switch, TextInput, View, type TextInputProps } from "react-native";
import { ErrorApi, type ClienteApi } from "@/api";
import { adelantoMaximo, adelantoMinimo, cambiarAdelanto, cambiarInterruptor, tiposDeParte } from "@/dominio/ajustes-lectura";
import type { RepositorioBiblioteca } from "@/dominio/biblioteca";
import type { PreferenciaTema } from "@/dominio/tema";
import { usarAplicacion } from "@/estado/aplicacion";
import { usarCargaEnFoco } from "@/estado/carga-en-foco";
import { Boton, EstadoCargando, EstadoError, EstadoVacio, medidas, Pantalla, Tarjeta, Texto, usarTema } from "@/ui";

const temas: readonly { valor: PreferenciaTema; etiqueta: string }[] = [
  { valor: "sistema", etiqueta: "Sistema" }, { valor: "claro", etiqueta: "Claro" }, { valor: "oscuro", etiqueta: "Oscuro" },
];
const formatoBytes = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

function Campo({ etiqueta, ...props }: TextInputProps & { etiqueta: string }) {
  const { colores } = usarTema();
  const [enFoco, cambiarFoco] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Texto>{etiqueta}</Texto>
      <TextInput
        {...props}
        accessibilityLabel={etiqueta}
        placeholderTextColor={colores.secundario}
        onFocus={() => { cambiarFoco(true); }}
        onBlur={() => { cambiarFoco(false); }}
        style={{
          minHeight: medidas.zonaTactil, borderRadius: medidas.radio, borderWidth: 2, padding: 12, fontSize: 16,
          borderColor: enFoco ? colores.primario : colores.borde, color: colores.texto, backgroundColor: colores.fondo,
        }}
      />
    </View>
  );
}

function Espacio({ biblioteca }: { biblioteca: RepositorioBiblioteca }) {
  const cargar = useCallback(() => biblioteca.bytesDescargados(), [biblioteca]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  return (
    <Tarjeta>
      <Texto variante="titulo">Almacenamiento</Texto>
      {carga.estado === "cargando" && <EstadoCargando mensaje="Consultando el espacio de las descargas…" />}
      {carga.estado === "error" && <EstadoError mensaje="No se pudo consultar el espacio ocupado." reintentar={reintentar} />}
      {carga.estado === "lista" && (
        <Texto>Descargas guardadas: {carga.datos < 1024 * 1024 ? `${formatoBytes.format(carga.datos)} bytes`
          : `${formatoBytes.format(carga.datos / (1024 * 1024))} MiB`}</Texto>
      )}
    </Tarjeta>
  );
}

function Lectura({ api }: { api: ClienteApi }) {
  const { colores } = usarTema();
  const cargar = useCallback(() => api.ajustes(), [api]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  const [guardados, cambiarGuardados] = useState<AjustesLectura | null>(null);
  const [error, cambiarError] = useState<string | null>(null);
  const [guardando, cambiarGuardando] = useState(false);
  const ocupada = useRef(false);
  const actuales = guardados ?? (carga.estado === "lista" ? carga.datos : null);

  const guardar = (nuevos: AjustesLectura) => {
    if (ocupada.current) return;
    ocupada.current = true;
    cambiarGuardando(true);
    cambiarError(null);
    void api.guardarAjustes(nuevos).then(cambiarGuardados).catch(() => {
      cambiarError("No se pudieron guardar los ajustes de lectura. Comprueba el servidor e inténtalo de nuevo.");
    }).finally(() => {
      ocupada.current = false;
      cambiarGuardando(false);
    });
  };

  return (
    <Tarjeta>
      <Texto variante="titulo">Lectura</Texto>
      {carga.estado === "cargando" && <EstadoCargando mensaje="Cargando ajustes de lectura…" />}
      {carga.estado === "error" && <EstadoError mensaje="No se pudieron cargar los ajustes de lectura. Comprueba que el servidor esté activo y actualizado." reintentar={reintentar} />}
      {error !== null && <EstadoError mensaje={error} />}
      {actuales !== null && (
        <>
          <Texto variante="secundario">Elige qué partes del libro se leen en voz alta además del contenido principal.</Texto>
          {tiposDeParte.map(({ clave, etiqueta }) => (
            <View key={clave} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: medidas.zonaTactil }}>
              <Texto>{etiqueta}</Texto>
              <Switch accessibilityLabel={`Leer ${etiqueta.toLowerCase()}`} value={actuales[clave]} disabled={guardando}
                trackColor={{ true: colores.primario, false: colores.borde }} thumbColor={colores.superficie}
                onValueChange={(valor) => { guardar(cambiarInterruptor(actuales, clave, valor)); }} />
            </View>
          ))}
          <Texto>Convertir por adelantado</Texto>
          <View style={{ flexDirection: "row", alignItems: "center", gap: medidas.espacio }}>
            <Boton etiqueta="−" accesibilidad="Convertir menos bloques por adelantado" variante="secundario"
              deshabilitado={guardando || actuales.adelanto <= adelantoMinimo} alPulsar={() => { guardar(cambiarAdelanto(actuales, -1)); }} />
            <Texto accessibilityLiveRegion="polite" accessibilityLabel={`${actuales.adelanto.toString()} bloques por adelantado`}
              style={{ minWidth: 32, textAlign: "center", fontWeight: "700" }}>{actuales.adelanto.toString()}</Texto>
            <Boton etiqueta="+" accesibilidad="Convertir más bloques por adelantado" variante="secundario"
              deshabilitado={guardando || actuales.adelanto >= adelantoMaximo} alPulsar={() => { guardar(cambiarAdelanto(actuales, 1)); }} />
          </View>
          <Texto variante="secundario">Cuántos bloques de audio prepara el PC por delante de donde escuchas.</Texto>
        </>
      )}
    </Tarjeta>
  );
}

function OpcionesVoz({ api, seleccion, alElegir, deshabilitado }: {
  api: ClienteApi; seleccion: string | null; alElegir: (vozId: string | null) => void; deshabilitado: boolean;
}) {
  const cargar = useCallback(() => api.listarVoces(), [api]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  if (carga.estado === "cargando") return <EstadoCargando mensaje="Cargando voces…" />;
  if (carga.estado === "error") return <EstadoError mensaje="No se pudieron cargar las voces. Comprueba que el servidor esté activo." reintentar={reintentar} />;
  if (carga.datos.length === 0) return <EstadoVacio titulo="No hay voces disponibles" mensaje="Añade una voz en el servidor y vuelve a Ajustes." />;
  const vozNoDisponible = seleccion !== null && !carga.datos.some((voz) => voz.id === seleccion);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Voz para narrar" style={{ gap: medidas.espacio }}>
      {vozNoDisponible && <Texto variante="secundario">La voz guardada ya no está disponible.</Texto>}
      <Boton etiqueta="Sin preferencia" accesibilidad="Voz: sin preferencia" variante="secundario" seleccionado={seleccion === null}
        deshabilitado={deshabilitado} alPulsar={() => { alElegir(null); }} />
      {carga.datos.map((voz) => (
        <Boton key={voz.id} etiqueta={`${voz.nombre} (${voz.idioma})`} variante="secundario" seleccionado={voz.id === seleccion}
          deshabilitado={deshabilitado} alPulsar={() => { alElegir(voz.id); }} />
      ))}
    </View>
  );
}

type AplicacionLista = Extract<ReturnType<typeof usarAplicacion>, { estado: "lista" }>;

function ContenidoAjustes({ aplicacion }: { aplicacion: AplicacionLista }) {
  const [direccion, ponerDireccion] = useState(aplicacion.preferencias.direccion ?? "");
  const [codigo, ponerCodigo] = useState("");
  const [nombre, ponerNombre] = useState("");
  const [mensaje, cambiarMensaje] = useState<string | null>(null);
  const [operacion, cambiarOperacion] = useState<string | null>(null);
  const ocupada = useRef(false);
  const ejecutar = (aviso: string, accion: () => Promise<void>, errorLocal: string) => {
    if (ocupada.current) return;
    ocupada.current = true;
    cambiarMensaje(null);
    cambiarOperacion(aviso);
    void accion().catch((error: unknown) => { cambiarMensaje(error instanceof ErrorApi ? error.message : errorLocal); }).finally(() => {
      ocupada.current = false;
      cambiarOperacion(null);
    });
  };
  const vincular = () => {
    ejecutar("Vinculando el dispositivo…", async () => {
      await aplicacion.vincular(direccion, codigo, nombre);
      ponerCodigo("");
    }, "No se pudo vincular. Revisa la dirección, el código de 6 dígitos y el nombre del dispositivo.");
  };
  const confirmarDesvincular = () => {
    Alert.alert(
      "¿Desvincular el dispositivo?",
      "Tus libros y su avance se conservan. Para revocar también el acceso, elimina el dispositivo en la consola del PC.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Desvincular", style: "destructive", onPress: () => {
          ejecutar("Desvinculando el dispositivo…", () => aplicacion.desvincular(), "No se pudo desvincular. Inténtalo de nuevo.");
        } },
      ],
    );
  };

  return (
    <>
      {mensaje !== null && <EstadoError mensaje={mensaje} />}
      {operacion !== null && <EstadoCargando mensaje={operacion} />}
      <Tarjeta>
        <Texto variante="titulo">Conexión con tu PC</Texto>
        <Texto accessibilityLiveRegion="polite">{aplicacion.vinculado ? "Vinculado" : "No vinculado"}</Texto>
        {aplicacion.vinculado ? (
          <>
            <Texto variante="secundario" selectable>{aplicacion.preferencias.direccion}</Texto>
            <Boton etiqueta="Desvincular" variante="peligro" deshabilitado={operacion !== null} alPulsar={confirmarDesvincular} />
          </>
        ) : (
          <>
            <Texto variante="secundario">Usa la dirección y el código que aparecen en el servidor de tu PC. Si usas HTTP, conéctate solo desde una red privada de confianza.</Texto>
            <Campo etiqueta="Dirección del servidor" autoCapitalize="none" autoCorrect={false} keyboardType="url"
              placeholder="http://IP:puerto" value={direccion} onChangeText={ponerDireccion} editable={operacion === null} />
            <Campo etiqueta="Código de vinculación (6 dígitos)" keyboardType="number-pad" maxLength={6}
              value={codigo} onChangeText={ponerCodigo} editable={operacion === null} />
            <Campo etiqueta="Nombre del dispositivo" maxLength={40} value={nombre} onChangeText={ponerNombre} editable={operacion === null} />
            <Boton etiqueta="Vincular dispositivo" deshabilitado={operacion !== null || !direccion.trim() || codigo.length !== 6 || !nombre.trim()}
              alPulsar={vincular} />
          </>
        )}
      </Tarjeta>
      {aplicacion.api !== null && <Lectura api={aplicacion.api} />}
      <Tarjeta>
        <Texto variante="titulo">Voz</Texto>
        {aplicacion.api === null ? <Texto variante="secundario">Vincula el dispositivo para consultar las voces.</Texto>
          : <OpcionesVoz api={aplicacion.api} seleccion={aplicacion.preferencias.vozId} deshabilitado={operacion !== null}
            alElegir={(vozId) => {
              ejecutar("Guardando la voz…", () => aplicacion.elegirVoz(vozId), "No se pudo guardar la voz.");
            }} />}
      </Tarjeta>
      <Tarjeta>
        <Texto variante="titulo">Tema</Texto>
        <View accessibilityRole="radiogroup" accessibilityLabel="Tema de la aplicación" style={{ gap: medidas.espacio }}>
          {temas.map(({ valor, etiqueta }) => (
            <Boton key={valor} etiqueta={etiqueta} accesibilidad={`Tema: ${etiqueta}`} variante="secundario"
              seleccionado={aplicacion.preferencias.tema === valor} deshabilitado={operacion !== null}
              alPulsar={() => {
                ejecutar("Guardando el tema…", () => aplicacion.elegirTema(valor), "No se pudo guardar el tema.");
              }} />
          ))}
        </View>
      </Tarjeta>
      <Espacio biblioteca={aplicacion.biblioteca} />
    </>
  );
}

export default function Ajustes() {
  const aplicacion = usarAplicacion();
  return (
    <Pantalla>
      {aplicacion.estado === "cargando" && <EstadoCargando mensaje="Cargando ajustes…" />}
      {aplicacion.estado === "error" && <EstadoError mensaje="No se pudieron cargar los ajustes." reintentar={aplicacion.reintentar} />}
      {aplicacion.estado === "lista" && <ContenidoAjustes aplicacion={aplicacion} />}
    </Pantalla>
  );
}
