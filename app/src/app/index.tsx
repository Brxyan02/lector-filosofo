import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import type { ClienteApi } from "@/api";
import { accionAlTocar, construirFilasInicio, type FilaInicio, type LibroInicio, type RepositorioInicio } from "@/dominio/inicio";
import { mensajeError } from "@/dominio/importacion";
import type { RutaMenu } from "@/dominio/menu";
import type { Perfil, RepositorioPerfil } from "@/dominio/perfil";
import { usarAplicacion } from "@/estado/aplicacion";
import { descargarAudioDelLibro } from "@/estado/gestor-descargas";
import { servicioDeMusica } from "@/estado/musica";
import { crearOperacionesLibro } from "@/estado/operaciones-libro";
import { Boton, Dialogo, EstadoCargando, EstadoError, EstadoVacio, HojaInferior, medidas, Pantalla, Tarjeta, Texto, TituloSeccion, type AccionHoja } from "@/ui";
import { LibroCuadricula, LibroEscuchando } from "@/ui/libros";
import { usarEstiloLista } from "@/ui/lista";
import { BotonAnadir, BotonMenu, MenuLateral } from "@/ui/menu-lateral";

type Capa =
  | { tipo: "opciones"; item: LibroInicio }
  | { tipo: "borrar"; item: LibroInicio }
  | { tipo: "salir" }
  | { tipo: "aviso"; titulo: string; mensaje: string };

type AplicacionLista = Extract<ReturnType<typeof usarAplicacion>, { estado: "lista" }>;

interface PropsBiblioteca {
  inicio: RepositorioInicio;
  perfil: RepositorioPerfil;
  biblioteca: AplicacionLista["biblioteca"];
  bloques: AplicacionLista["bloques"];
  musica: AplicacionLista["musica"];
  api: ClienteApi | null;
  desvincular: () => Promise<void>;
}

function Biblioteca({ inicio, perfil, biblioteca, bloques, musica, api, desvincular }: PropsBiblioteca) {
  const router = useRouter();
  const estilo = usarEstiloLista();
  const operaciones = useMemo(() => api === null ? null : crearOperacionesLibro(api, biblioteca, bloques, servicioDeMusica(api, musica)), [api, biblioteca, bloques, musica]);
  const [items, cambiarItems] = useState<LibroInicio[] | null>(null);
  const [datosPerfil, cambiarPerfil] = useState<Perfil | null>(null);
  const [error, cambiarError] = useState<string | null>(null);
  const [actualizando, cambiarActualizando] = useState(false);
  const [borrando, cambiarBorrando] = useState(false);
  const [menuAbierto, cambiarMenuAbierto] = useState(false);
  const [capa, cambiarCapa] = useState<Capa | null>(null);
  const cerrarCapa = () => { cambiarCapa(null); };
  const foco = useRef<AbortController | null>(null);
  const trabajo = useRef<AbortSignal | null>(null);
  const borrado = useRef(false);
  const filas = useMemo(() => construirFilasInicio(items ?? []), [items]);

  const actualizar = useCallback(async (signal: AbortSignal) => {
    if (trabajo.current === signal || borrado.current) return;
    trabajo.current = signal;
    cambiarActualizando(operaciones !== null);
    cambiarError(null);
    const vigente = () => !signal.aborted;
    try {
      cambiarPerfil(await perfil.obtenerPerfil());
      const locales = await inicio.listarInicio();
      if (!vigente()) return;
      cambiarItems(locales);
      if (operaciones === null) return;
      try {
        await operaciones.sincronizar(signal);
      } finally {
        const nuevos = await inicio.listarInicio();
        if (vigente()) cambiarItems(nuevos);
      }
    } catch (fallo) {
      if (vigente()) cambiarError(mensajeError(fallo, "No se pudo actualizar la biblioteca. Comprueba el servidor e inténtalo de nuevo."));
    } finally {
      if (trabajo.current === signal) trabajo.current = null;
      if (vigente()) cambiarActualizando(false);
    }
  }, [inicio, perfil, operaciones]);

  useFocusEffect(useCallback(() => {
    const control = new AbortController();
    foco.current = control;
    void actualizar(control.signal);
    return () => { control.abort(); foco.current = null; };
  }, [actualizar]));

  const reintentar = () => {
    if (foco.current !== null) void actualizar(foco.current.signal);
  };

  const abrir = (item: LibroInicio) => {
    const accion = accionAlTocar(item.libro);
    if (accion.tipo === "aviso") {
      cambiarCapa({ tipo: "aviso", titulo: item.libro.titulo, mensaje: accion.mensaje });
      return;
    }
    router.push({ pathname: "/reproductor/[libroId]", params: { libroId: item.libro.id } });
  };

  const borrarLibro = (item: LibroInicio) => {
    cerrarCapa();
    if (operaciones === null || trabajo.current !== null || borrado.current) return;
    borrado.current = true;
    cambiarBorrando(true);
    cambiarError(null);
    void operaciones.borrar(item.libro.id)
      .then(async () => { cambiarItems(await inicio.listarInicio()); })
      .catch((fallo: unknown) => { cambiarError(mensajeError(fallo, "No se pudo borrar el libro. Comprueba el servidor e inténtalo de nuevo.")); })
      .finally(() => { borrado.current = false; cambiarBorrando(false); });
  };

  const descargarAudio = (item: LibroInicio) => {
    if (api === null) return;
    cerrarCapa();
    void descargarAudioDelLibro(api, bloques, item.libro.id)
      .then(({ listos }) => {
        cambiarCapa({ tipo: "aviso", titulo: item.libro.titulo, mensaje: listos === 0
          ? "Todavía no hay audio generado. Abre el libro y deja que el PC prepare los primeros bloques."
          : "Descargando el audio generado. Podrás escucharlo sin conexión cuando termine." });
      })
      .catch((fallo: unknown) => { cambiarError(mensajeError(fallo, "No se pudo descargar el audio. Comprueba el servidor e inténtalo de nuevo.")); });
  };

  const accionesDe = (item: LibroInicio): AccionHoja[] => [
    { clave: "descargar", etiqueta: "Descargar audio", icono: "file-download", deshabilitada: api === null, alPulsar: () => { descargarAudio(item); } },
    { clave: "favorito", etiqueta: item.favorito ? "Quitar de favoritos" : "Marcar como favorito", icono: item.favorito ? "favorite" : "favorite-border",
      alPulsar: () => {
        cerrarCapa();
        void inicio.marcarFavorito(item.libro.id, !item.favorito)
          .then(async () => { cambiarItems(await inicio.listarInicio()); })
          .catch(() => { cambiarError("No se pudo guardar el favorito. Inténtalo de nuevo."); });
      } },
    ...(operaciones === null ? [] : [{ clave: "borrar", etiqueta: "Borrar libro", icono: "delete" as const, peligrosa: true,
      alPulsar: () => { cambiarCapa({ tipo: "borrar", item }); } }]),
  ];

  const mostrarOpciones = (item: LibroInicio) => { cambiarCapa({ tipo: "opciones", item }); };

  const elegirRuta = (ruta: RutaMenu) => {
    cambiarMenuAbierto(false);
    if (ruta !== "/") router.push(ruta);
  };

  const salir = () => {
    cambiarMenuAbierto(false);
    cambiarCapa({ tipo: "salir" });
  };

  const confirmarSalida = () => {
    cerrarCapa();
    void desvincular().then(() => { router.replace("/ajustes"); }).catch(() => { cambiarError("No se pudo salir. Inténtalo de nuevo."); });
  };

  const renderizar = ({ item: fila }: { item: FilaInicio }) => {
    if (fila.tipo === "seccion") return <TituloSeccion>{fila.titulo}</TituloSeccion>;
    if (fila.tipo === "escuchando") return <LibroEscuchando item={fila.item} alAbrir={abrir} alOpciones={mostrarOpciones} />;
    const [primero, segundo] = fila.items;
    return (
      <View style={{ flexDirection: "row", gap: medidas.espacio }}>
        <LibroCuadricula item={primero} alAbrir={abrir} alOpciones={mostrarOpciones} />
        {segundo === null ? <View style={{ flex: 1 }} /> : <LibroCuadricula item={segundo} alAbrir={abrir} alOpciones={mostrarOpciones} />}
      </View>
    );
  };

  return (
    <>
      <Stack.Screen options={{
        headerLeft: () => <BotonMenu alPulsar={() => { cambiarMenuAbierto(true); }} />,
        headerRight: () => api === null ? null : <BotonAnadir alPulsar={() => { router.push("/anadir"); }} />,
      }} />
      <FlatList {...estilo} data={filas} keyExtractor={(fila) => fila.clave} renderItem={renderizar}
        refreshing={actualizando} onRefresh={reintentar}
        ListHeaderComponent={(
          <View style={{ gap: medidas.espacio }}>
            {api === null && (
              <Tarjeta>
                <TituloSeccion>Dispositivo no vinculado</TituloSeccion>
                <Texto variante="secundario">Vincula el dispositivo con tu PC para añadir libros y escucharlos.</Texto>
                <Boton etiqueta="Ir a Ajustes" alPulsar={() => { router.push("/ajustes"); }} />
              </Tarjeta>
            )}
            {error !== null && <EstadoError mensaje={error} reintentar={reintentar} />}
            {borrando && <EstadoCargando mensaje="Borrando libro…" />}
          </View>
        )}
        ListEmptyComponent={items === null && error === null ? <EstadoCargando mensaje="Cargando biblioteca…" />
          : actualizando ? <EstadoCargando mensaje="Buscando libros en el servidor…" />
          : items === null ? undefined : (
            <View style={{ gap: medidas.espacio }}>
              <EstadoVacio titulo="Aún no hay libros" mensaje={api === null
                ? "Vincula tu PC en Ajustes para añadir el primer PDF." : "Añade tu primer PDF para empezar."} />
            </View>
          )}
      />
      <HojaInferior visible={capa?.tipo === "opciones"} titulo={capa?.tipo === "opciones" ? capa.item.libro.titulo : ""}
        acciones={capa?.tipo === "opciones" ? accionesDe(capa.item) : []} alCerrar={cerrarCapa} />
      <Dialogo visible={capa?.tipo === "borrar"} titulo="¿Borrar el libro?" peligroso etiquetaConfirmar="Borrar libro" alCerrar={cerrarCapa}
        mensaje={capa?.tipo === "borrar" ? `Se borrará «${capa.item.libro.titulo}» del teléfono y del servidor, incluidas sus descargas. Perderás el avance.` : ""}
        alConfirmar={() => { if (capa?.tipo === "borrar") borrarLibro(capa.item); }} />
      <Dialogo visible={capa?.tipo === "salir"} titulo="¿Salir?" peligroso etiquetaConfirmar="Salir" alCerrar={cerrarCapa} alConfirmar={confirmarSalida}
        mensaje="Se desvinculará este teléfono del servidor. Tus libros descargados se conservan y podrás vincularlo de nuevo con un código." />
      <Dialogo visible={capa?.tipo === "aviso"} titulo={capa?.tipo === "aviso" ? capa.titulo : ""} mensaje={capa?.tipo === "aviso" ? capa.mensaje : ""} alCerrar={cerrarCapa} />
      <MenuLateral abierto={menuAbierto} perfil={datosPerfil} alCerrar={() => { cambiarMenuAbierto(false); }} alElegir={elegirRuta}
        alAbrirPerfil={() => { cambiarMenuAbierto(false); router.push("/perfil"); }} alSalir={salir} />
    </>
  );
}

export default function Inicio() {
  const aplicacion = usarAplicacion();
  if (aplicacion.estado === "cargando") return <Pantalla><EstadoCargando mensaje="Abriendo biblioteca…" /></Pantalla>;
  if (aplicacion.estado === "error") return <Pantalla><EstadoError mensaje="No se pudo abrir la biblioteca." reintentar={aplicacion.reintentar} /></Pantalla>;
  return <Biblioteca inicio={aplicacion.inicio} perfil={aplicacion.perfil} biblioteca={aplicacion.biblioteca} bloques={aplicacion.bloques} musica={aplicacion.musica} api={aplicacion.api} desvincular={() => aplicacion.desvincular()} />;
}
