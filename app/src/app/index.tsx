import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import type { ClienteApi } from "@/api";
import { archivosAudio } from "@/datos/archivos-audio";
import type { RepositorioBiblioteca, ResumenLibro } from "@/dominio/biblioteca";
import { crearGestorDescargas } from "@/dominio/descargas";
import { mensajeError, motivoPdfRechazado } from "@/dominio/importacion";
import { borrarLibro, sincronizarBiblioteca } from "@/dominio/sincronizacion";
import { usarAplicacion } from "@/estado/aplicacion";
import { Boton, EstadoCargando, EstadoError, EstadoVacio, medidas, Pantalla, Tarjeta, Texto } from "@/ui";
import { usarEstiloLista } from "@/ui/lista";

function textoAvance({ avance, ordenCapituloAvance }: ResumenLibro) {
  return avance === null || ordenCapituloAvance === null ? "Sin avance guardado"
    : `Capítulo ${(ordenCapituloAvance + 1).toString()}, párrafo ${(avance.parrafo + 1).toString()}, segundo ${Math.floor(avance.segundo).toString()}`;
}

function TarjetaLibro({ resumen, ocupado, vinculado, alBorrar }: {
  resumen: ResumenLibro; ocupado: boolean; vinculado: boolean; alBorrar: () => void;
}) {
  const router = useRouter();
  const { libro, incluidos, narrados } = resumen;
  const estado = `${narrados.toString()} de ${incluidos.toString()} capítulos narrados`;
  const avance = textoAvance(resumen);
  return (
    <Tarjeta>
      <Pressable accessibilityRole="button" accessibilityLabel={`Escuchar ${libro.titulo}. ${estado}. ${avance}.`}
        style={{ minHeight: medidas.zonaTactil, gap: 4 }} onPress={() => {
          router.push({ pathname: "/reproductor/[libroId]", params: { libroId: libro.id } });
        }}>
        <Texto variante="titulo">{libro.titulo}</Texto>
        <Texto>{estado}</Texto>
        <Texto variante="secundario">{avance}</Texto>
      </Pressable>
      {libro.estado === "procesando" && <Texto variante="secundario">El PC está preparando el texto. Actualiza la biblioteca en unos minutos.</Texto>}
      {libro.estado === "con-error" && <Texto variante="error">{motivoPdfRechazado(libro.motivoError)}</Texto>}
      {(libro.estado === "por-revisar" || libro.estado === "listo") && (
        <Boton etiqueta="Revisar texto y audio" accesibilidad={`Revisar texto y audio de ${libro.titulo}`} variante="secundario"
          alPulsar={() => { router.push({ pathname: "/revisar/[libroId]", params: { libroId: libro.id } }); }} />
      )}
      {vinculado && <Boton etiqueta="Borrar libro" accesibilidad={`Borrar ${libro.titulo}`} variante="peligro"
        deshabilitado={ocupado} alPulsar={alBorrar} />}
    </Tarjeta>
  );
}

function LibrosLocales({ biblioteca, api }: { biblioteca: RepositorioBiblioteca; api: ClienteApi | null }) {
  const router = useRouter();
  const estilo = usarEstiloLista();
  const [resumenes, cambiarResumenes] = useState<ResumenLibro[] | null>(null);
  const [error, cambiarError] = useState<string | null>(null);
  const [actualizando, cambiarActualizando] = useState(false);
  const [borrando, cambiarBorrando] = useState(false);
  const foco = useRef<AbortController | null>(null);
  const trabajo = useRef<AbortSignal | null>(null);
  const borrado = useRef(false);
  const hayOperacion = () => trabajo.current !== null || borrado.current;

  const actualizar = useCallback(async (signal: AbortSignal) => {
    if (trabajo.current === signal || borrado.current) return;
    trabajo.current = signal;
    cambiarActualizando(api !== null);
    cambiarError(null);
    const vigente = () => !signal.aborted;
    try {
      const locales = await biblioteca.listarResumenes();
      if (!vigente()) return;
      cambiarResumenes(locales);
      if (api === null) return;
      try {
        await sincronizarBiblioteca(api, biblioteca, signal);
      } finally {
        const nuevos = await biblioteca.listarResumenes();
        if (vigente()) cambiarResumenes(nuevos);
      }
    } catch (fallo) {
      if (vigente()) cambiarError(mensajeError(fallo, "No se pudo actualizar la biblioteca. Comprueba el servidor e inténtalo de nuevo."));
    } finally {
      if (trabajo.current === signal) trabajo.current = null;
      if (vigente()) cambiarActualizando(false);
    }
  }, [api, biblioteca]);

  useFocusEffect(useCallback(() => {
    const control = new AbortController();
    foco.current = control;
    void actualizar(control.signal);
    return () => { control.abort(); foco.current = null; };
  }, [actualizar]));

  const reintentar = () => {
    if (foco.current !== null) void actualizar(foco.current.signal);
  };

  const confirmar = (resumen: ResumenLibro) => {
    if (api === null || hayOperacion()) return;
    Alert.alert("¿Borrar el libro?", `Se borrará «${resumen.libro.titulo}» del teléfono y del servidor, incluidas sus descargas. Perderás el avance.`,
      [{ text: "Cancelar", style: "cancel" }, { text: "Borrar libro", style: "destructive", onPress: () => {
        if (hayOperacion()) return;
        borrado.current = true;
        cambiarBorrando(true);
        cambiarError(null);
        void borrarLibro(api, biblioteca, crearGestorDescargas(api, archivosAudio, biblioteca), resumen.libro.id)
          .then(async () => { cambiarResumenes(await biblioteca.listarResumenes()); })
          .catch((fallo: unknown) => { cambiarError(mensajeError(fallo, "No se pudo borrar el libro. Comprueba el servidor e inténtalo de nuevo.")); })
          .finally(() => { borrado.current = false; cambiarBorrando(false); });
      } }]);
  };

  return (
    <FlatList {...estilo} data={resumenes ?? []} keyExtractor={({ libro }) => libro.id}
      refreshing={actualizando} onRefresh={reintentar}
      ListHeaderComponent={(
        <View style={{ gap: medidas.espacio }}>
          {api === null ? (
            <Tarjeta>
              <Texto variante="titulo">Dispositivo no vinculado</Texto>
              <Texto>Vincula el dispositivo con tu PC para añadir libros y generar narraciones.</Texto>
              <Boton etiqueta="Ir a Ajustes" alPulsar={() => { router.push("/ajustes"); }} />
            </Tarjeta>
          ) : (
            <>
              <Boton etiqueta="Añadir libro" alPulsar={() => { router.push("/anadir"); }} />
              <Boton etiqueta="Ajustes" variante="secundario" alPulsar={() => { router.push("/ajustes"); }} />
            </>
          )}
          {error !== null && <EstadoError mensaje={error} reintentar={reintentar} />}
          {borrando && <EstadoCargando mensaje="Borrando libro…" />}
        </View>
      )}
      ListEmptyComponent={resumenes === null && error === null ? <EstadoCargando mensaje="Cargando biblioteca…" />
        : actualizando ? <EstadoCargando mensaje="Buscando libros en el servidor…" />
        : resumenes === null ? undefined : <EstadoVacio titulo="Aún no hay libros" mensaje={api === null
          ? "Vincula tu PC en Ajustes para añadir el primer PDF." : "Añade tu primer PDF para empezar."} />}
      renderItem={({ item }) => <TarjetaLibro resumen={item} vinculado={api !== null} ocupado={actualizando || borrando}
        alBorrar={() => { confirmar(item); }} />}
    />
  );
}

export default function Biblioteca() {
  const aplicacion = usarAplicacion();
  if (aplicacion.estado === "cargando") return <Pantalla><EstadoCargando mensaje="Abriendo biblioteca…" /></Pantalla>;
  if (aplicacion.estado === "error") return <Pantalla><EstadoError mensaje="No se pudo abrir la biblioteca." reintentar={aplicacion.reintentar} /></Pantalla>;
  return <LibrosLocales biblioteca={aplicacion.biblioteca} api={aplicacion.api} />;
}
