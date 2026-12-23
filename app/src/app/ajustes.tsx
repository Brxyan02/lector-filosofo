import { useCallback, useRef, useState } from "react";
import type { AjustesLectura } from "@lector/contratos";
import { Alert, View } from "react-native";
import { ErrorApi, type ClienteApi } from "@/api";
import { cambiarInterruptor, tiposDeParte } from "@/dominio/ajustes-lectura";
import type { AjustesDeSonido, ClaveDeVolumen } from "@/dominio/sonido";
import type { RepositorioBiblioteca } from "@/dominio/biblioteca";
import type { PreferenciaTema } from "@/dominio/tema";
import { usarAplicacion } from "@/estado/aplicacion";
import { usarCargaEnFoco } from "@/estado/carga-en-foco";
import { Boton, CampoTexto, Deslizador, EstadoCargando, EstadoError, EstadoVacio, FilaAjuste, Icono, InterruptorAjuste, Pantalla, Segmentado, Tarjeta, Texto, TituloSeccion, usarTema } from "@/ui";

const temas: readonly { valor: PreferenciaTema; etiqueta: string }[] = [
  { valor: "sistema", etiqueta: "Sistema" }, { valor: "claro", etiqueta: "Claro" }, { valor: "oscuro", etiqueta: "Oscuro" },
];
const formatoBytes = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

function Espacio({ biblioteca }: { biblioteca: RepositorioBiblioteca }) {
  const cargar = useCallback(() => biblioteca.bytesDescargados(), [biblioteca]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  return (
    <>
      <TituloSeccion>Almacenamiento</TituloSeccion>
      <Tarjeta>
      {carga.estado === "cargando" && <EstadoCargando mensaje="Consultando el espacio de las descargas…" />}
      {carga.estado === "error" && <EstadoError mensaje="No se pudo consultar el espacio ocupado." reintentar={reintentar} />}
      {carga.estado === "lista" && (
        <Texto>Descargas guardadas: {carga.datos < 1024 * 1024 ? `${formatoBytes.format(carga.datos)} bytes`
          : `${formatoBytes.format(carga.datos / (1024 * 1024))} MiB`}</Texto>
      )}
      </Tarjeta>
    </>
  );
}

function Lectura({ api }: { api: ClienteApi }) {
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
    <>
      <TituloSeccion>Lectura</TituloSeccion>
      <Tarjeta>
        {carga.estado === "cargando" && <EstadoCargando mensaje="Cargando ajustes de lectura…" />}
        {carga.estado === "error" && <EstadoError mensaje="No se pudieron cargar los ajustes de lectura. Comprueba que el servidor esté activo y actualizado." reintentar={reintentar} />}
        {error !== null && <EstadoError mensaje={error} />}
        {actuales !== null && (
          <>
            <Texto variante="secundario">Elige qué partes del libro se leen en voz alta además del contenido principal.</Texto>
            {tiposDeParte.map(({ clave, etiqueta }) => (
              <InterruptorAjuste key={clave} titulo={etiqueta} valor={actuales[clave]} deshabilitado={guardando}
                alCambiar={(valor) => { guardar(cambiarInterruptor(actuales, clave, valor)); }} />
            ))}
          </>
        )}
      </Tarjeta>
    </>
  );
}

function FilaVoz({ nombre, etiqueta, activa, deshabilitado, alPulsar }: {
  nombre: string; etiqueta: string; activa: boolean; deshabilitado: boolean; alPulsar: () => void;
}) {
  const { colores } = usarTema();
  return (
    <View accessibilityRole="radio" accessibilityLabel={etiqueta} accessibilityState={{ checked: activa, disabled: deshabilitado }}
      accessible importantForAccessibility="yes" style={{ opacity: deshabilitado ? 0.5 : 1 }}
      onAccessibilityTap={deshabilitado ? undefined : alPulsar}>
      <FilaAjuste titulo={nombre} alPulsar={deshabilitado ? undefined : alPulsar}
        derecha={<Icono nombre={activa ? "radio-button-checked" : "radio-button-unchecked"} color={activa ? colores.primario : colores.secundario} />} />
    </View>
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
    <View accessibilityRole="radiogroup" accessibilityLabel="Voz para narrar">
      {vozNoDisponible && <Texto variante="secundario">La voz guardada ya no está disponible.</Texto>}
      <FilaVoz nombre="Sin preferencia" etiqueta="Voz: sin preferencia" activa={seleccion === null} deshabilitado={deshabilitado}
        alPulsar={() => { alElegir(null); }} />
      {carga.datos.map((voz) => (
        <FilaVoz key={voz.id} nombre={`${voz.nombre} (${voz.idioma})`} etiqueta={`Voz: ${voz.nombre} (${voz.idioma})`}
          activa={voz.id === seleccion} deshabilitado={deshabilitado} alPulsar={() => { alElegir(voz.id); }} />
      ))}
    </View>
  );
}

function Sonido({ repositorio }: { repositorio: AplicacionLista["sonido"] }) {
  const cargar = useCallback(() => repositorio.obtenerSonido(), [repositorio]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  const [local, cambiarLocal] = useState<AjustesDeSonido | null>(null);
  const [error, cambiarError] = useState<string | null>(null);
  const actuales = local ?? (carga.estado === "lista" ? carga.datos : null);
  const cambiar = (clave: ClaveDeVolumen, valor: number) => {
    if (actuales !== null) cambiarLocal({ ...actuales, [clave]: valor });
  };
  const guardar = (clave: ClaveDeVolumen, valor: number) => {
    if (actuales === null) return;
    const nuevos = { ...actuales, [clave]: valor };
    cambiarLocal(nuevos);
    cambiarError(null);
    void repositorio.guardarSonido(nuevos).catch(() => {
      cambiarError("No se pudo guardar el volumen. Inténtalo de nuevo.");
    });
  };
  return (
    <>
      <TituloSeccion>Sonido</TituloSeccion>
      <Tarjeta>
        {carga.estado === "cargando" && actuales === null && <EstadoCargando mensaje="Cargando el sonido…" />}
        {carga.estado === "error" && actuales === null && <EstadoError mensaje="No se pudieron cargar los volúmenes." reintentar={reintentar} />}
        {error !== null && <EstadoError mensaje={error} />}
        {actuales !== null && (
          <>
            <Texto variante="secundario">Los dos volúmenes dependen del volumen del teléfono: si lo bajas, bajan ambos.</Texto>
            <Texto>Volumen de lectura</Texto>
            <Deslizador etiqueta="Volumen de lectura" valor={actuales.volumenLectura}
              alCambiar={(valor) => { cambiar("volumenLectura", valor); }} alTerminar={(valor) => { guardar("volumenLectura", valor); }} />
            <Texto>Volumen de la música de fondo</Texto>
            <Deslizador etiqueta="Volumen de la música de fondo" valor={actuales.volumenFondo}
              alCambiar={(valor) => { cambiar("volumenFondo", valor); }} alTerminar={(valor) => { guardar("volumenFondo", valor); }} />
          </>
        )}
      </Tarjeta>
    </>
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
      <TituloSeccion>Conexión con tu PC</TituloSeccion>
      <Tarjeta>
        <FilaAjuste titulo={aplicacion.vinculado ? "Vinculado" : "No vinculado"}
          descripcion={aplicacion.vinculado ? aplicacion.preferencias.direccion ?? undefined : undefined} />
        {aplicacion.vinculado ? (
          <Boton etiqueta="Desvincular" icono="link-off" variante="peligro" deshabilitado={operacion !== null} alPulsar={confirmarDesvincular} />
        ) : (
          <>
            <Texto variante="secundario">Usa la dirección y el código que aparecen en el servidor de tu PC. Si usas HTTP, conéctate solo desde una red privada de confianza.</Texto>
            <CampoTexto etiqueta="Dirección del servidor" autoCapitalize="none" autoCorrect={false} keyboardType="url"
              placeholder="http://IP:puerto" value={direccion} onChangeText={ponerDireccion} editable={operacion === null} />
            <CampoTexto etiqueta="Código de vinculación (6 dígitos)" keyboardType="number-pad" maxLength={6}
              value={codigo} onChangeText={ponerCodigo} editable={operacion === null} />
            <CampoTexto etiqueta="Nombre del dispositivo" maxLength={40} value={nombre} onChangeText={ponerNombre} editable={operacion === null} />
            <Boton etiqueta="Vincular dispositivo" deshabilitado={operacion !== null || !direccion.trim() || codigo.length !== 6 || !nombre.trim()}
              alPulsar={vincular} />
          </>
        )}
      </Tarjeta>
      {aplicacion.api !== null && <Lectura api={aplicacion.api} />}
      <TituloSeccion>Voz</TituloSeccion>
      <Tarjeta>
        {aplicacion.api === null ? <Texto variante="secundario">Vincula el dispositivo para consultar las voces.</Texto>
          : <OpcionesVoz api={aplicacion.api} seleccion={aplicacion.preferencias.vozId} deshabilitado={operacion !== null}
            alElegir={(vozId) => {
              ejecutar("Guardando la voz…", () => aplicacion.elegirVoz(vozId), "No se pudo guardar la voz.");
            }} />}
      </Tarjeta>
      <Sonido repositorio={aplicacion.sonido} />
      <TituloSeccion>Tema</TituloSeccion>
      <Tarjeta>
        <Segmentado etiqueta="Tema de la aplicación" opciones={temas} valor={aplicacion.preferencias.tema} deshabilitado={operacion !== null}
          alCambiar={(valor) => {
            ejecutar("Guardando el tema…", () => aplicacion.elegirTema(valor), "No se pudo guardar el tema.");
          }} />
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
