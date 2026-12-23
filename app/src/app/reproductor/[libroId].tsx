import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { archivosBloques } from "@/datos/archivos-bloques";
import { crearFuenteDeBloques } from "@/datos/fuente-de-bloques";
import { crearMotorDeMusicaExpo } from "@/datos/motor-de-musica-expo";
import { crearMotorExpoAudio } from "@/datos/motor-expo-audio";
import { leerLibroParaReproducir } from "@/datos/reproduccion-local";
import { seleccionarAudio } from "@/datos/seleccionar-audio";
import { crearControlDeMusica, type ControlDeMusica } from "@/dominio/control-musica";
import type { GestorDescargasBloques } from "@/dominio/descargas-bloques";
import { crearMusicaDeFondo, type MusicaDeFondo } from "@/dominio/musica-de-fondo";
import { crearReproductor, type Reproductor, type Velocidad } from "@/dominio/reproductor";
import type { AjustesDeSonido } from "@/dominio/sonido";
import { identificador } from "@/dominio/validacion";
import { usarAplicacion } from "@/estado/aplicacion";
import { gestorDeDescargas } from "@/estado/gestor-descargas";
import { servicioDeMusica } from "@/estado/musica";
import { usarPortada } from "@/estado/portadas";
import { usarCargaEnFoco } from "@/estado/carga-en-foco";
import { BotonIcono, EstadoCargando, EstadoError, EstadoVacio, Pantalla, medidas, usarTema } from "@/ui";
import { VentanaDeMusica } from "@/ui/ventana-musica";
import { ReproductorEnPantalla } from "@/ui/reproductor";

type AplicacionLista = Extract<ReturnType<typeof usarAplicacion>, { estado: "lista" }>;
type Lectura = NonNullable<Awaited<ReturnType<typeof leerLibroParaReproducir>>>;
type LecturaConPlan = Lectura & { plan: NonNullable<Lectura["plan"]> };

interface CargaDelLibro {
  lectura: Awaited<ReturnType<typeof leerLibroParaReproducir>>;
  velocidad: Velocidad;
  sonido: AjustesDeSonido;
}

interface SesionActiva {
  reproductor: Reproductor;
  musica: MusicaDeFondo;
  control: ControlDeMusica;
}

type EstadoDescarga = "pendiente" | "descargando" | "completa" | "vacia";

function BotonDescargaLibro({ libroId, gestor, bloques }: {
  libroId: string; gestor: GestorDescargasBloques; bloques: AplicacionLista["bloques"];
}) {
  const { colores } = usarTema();
  const [estado, cambiarEstado] = useState<EstadoDescarga>("vacia");
  const revisar = useCallback(async () => {
    const plan = await bloques.obtenerPlan(libroId);
    const listos = (plan?.secciones ?? []).flatMap((seccion) => seccion.bloques).filter(({ estado: fase }) => fase === "listo");
    if (gestor.descargandoTodo()) { cambiarEstado("descargando"); return; }
    if (listos.length === 0) { cambiarEstado("vacia"); return; }
    const guardados = new Set((await bloques.listarBloques(libroId)).filter(({ estado: fase }) => fase === "guardada").map(({ bloqueId }) => bloqueId));
    cambiarEstado(listos.every(({ id }) => guardados.has(id)) ? "completa" : "pendiente");
  }, [libroId, gestor, bloques]);
  useEffect(() => {
    void revisar();
    const retirar = gestor.suscribir(() => { void revisar(); });
    const intervalo = setInterval(() => { void revisar(); }, 5_000);
    return () => { retirar(); clearInterval(intervalo); };
  }, [gestor, revisar]);
  const descargar = () => {
    void bloques.obtenerPlan(libroId).then((plan) => {
      const todos = (plan?.secciones ?? []).flatMap((seccion) => seccion.bloques);
      cambiarEstado("descargando");
      return gestor.descargarTodo(libroId, todos);
    }).catch(() => undefined).finally(() => { void revisar(); });
  };
  if (estado === "descargando") {
    return (
      <View accessible accessibilityLabel="Descargando audio" style={{ width: medidas.zonaTactil, height: medidas.zonaTactil, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colores.primario} />
      </View>
    );
  }
  if (estado === "completa") return <BotonIcono icono="download-done" etiqueta="Audio descargado en el teléfono" deshabilitado alPulsar={() => undefined} />;
  return <BotonIcono icono="file-download" etiqueta="Descargar el audio generado para escuchar sin conexión"
    deshabilitado={estado === "vacia"} alPulsar={descargar} />;
}

function SesionDeEscucha({ lectura, velocidad, sonido, aplicacion }: {
  lectura: LecturaConPlan;
  velocidad: Velocidad;
  sonido: AjustesDeSonido;
  aplicacion: AplicacionLista;
}) {
  const { biblioteca, bloques, api, preferenciasReproduccion, inicio, perfil, musica: repositorioMusica } = aplicacion;
  const portadaUri = usarPortada(lectura.libro.id);
  const [activa, cambiarActiva] = useState<SesionActiva | null>(null);
  const [musicaAbierta, cambiarMusicaAbierta] = useState(false);
  const [falloMusica, cambiarFalloMusica] = useState(false);
  const sonidoInicial = useRef(sonido);
  const gestor = useMemo(() => gestorDeDescargas(api, bloques), [api, bloques]);
  useEffect(() => {
    let sesionActual: Reproductor | null = null;
    const sesion = crearReproductor({
      registro: {
        registrarTiempoEscuchado: (segundos) => perfil.registrarTiempoEscuchado(segundos),
        marcarLibroTerminado: (libroId) => inicio.marcarLibroTerminado(libroId),
      },
      libro: { id: lectura.libro.id, titulo: lectura.libro.titulo },
      plan: lectura.plan,
      partes: lectura.partes,
      avance: lectura.avance,
      velocidad,
      volumen: sonidoInicial.current.volumenLectura,
      reloj: Date.now,
      temporizador: (accion, milisegundos) => {
        const id = setTimeout(accion, milisegundos);
        return () => { clearTimeout(id); };
      },
      motor: crearMotorExpoAudio(),
      fuente: crearFuenteDeBloques(gestor, archivosBloques, bloques),
      obtenerPlan: async () => {
        if (api === null) throw new Error("Sin servidor.");
        const plan = await api.planLectura(lectura.libro.id);
        await bloques.guardarPlan(plan);
        return plan;
      },
      informarEscucha: async (libroId, solicitud) => {
        if (api !== null) await api.informarEscucha(libroId, solicitud);
      },
      guardarAvance: async (avance) => {
        await biblioteca.guardarAvance(avance);
        const vista = sesionActual?.leer();
        if (vista !== undefined && vista.duracionTotal > 0) {
          await inicio.registrarEscucha(lectura.libro.id, Math.min(1, Math.max(0, vista.posicion / vista.duracionTotal)));
        }
      },
      guardarVelocidad: (ritmo) => preferenciasReproduccion.guardarVelocidad(ritmo),
    });
    sesionActual = sesion;
    const musica = crearMusicaDeFondo({
      motor: crearMotorDeMusicaExpo(),
      volumen: sonidoInicial.current.volumenFondo,
      reloj: Date.now,
      temporizador: (accion, milisegundos) => {
        const id = setTimeout(accion, milisegundos);
        return () => { clearTimeout(id); };
      },
      alAvisar: () => { cambiarFalloMusica(true); },
    });
    const servicio = servicioDeMusica(api, repositorioMusica);
    const control = crearControlDeMusica({
      libroId: lectura.libro.id, servicio, api, musica, seleccionar: seleccionarAudio,
    });
    const dejarDeVigilar = control.suscribir(() => { cambiarFalloMusica(control.leer().aviso !== null); });
    const dejarDeSeguir = musica.seguir(sesion);
    let vigente = true;
    void servicio.resolver(lectura.libro.id).then((resultado) => {
      if (!vigente) return;
      musica.usarCancion(resultado.uri);
      cambiarFalloMusica(resultado.aviso !== null);
    }).catch(() => undefined);
    cambiarActiva({ reproductor: sesion, musica, control });
    void gestor.reconciliar(lectura.libro.id).then(() => sesion.abrir());
    return () => {
      vigente = false;
      dejarDeVigilar();
      dejarDeSeguir();
      musica.liberar();
      sesion.cerrar();
    };
  }, [lectura, velocidad, api, biblioteca, bloques, preferenciasReproduccion, inicio, perfil, gestor, repositorioMusica]);
  useEffect(() => {
    activa?.reproductor.cambiarVolumen(sonido.volumenLectura);
    activa?.musica.cambiarVolumen(sonido.volumenFondo);
  }, [activa, sonido]);
  if (activa === null) return <Pantalla><EstadoCargando mensaje="Preparando el reproductor…" /></Pantalla>;
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <BotonDescargaLibro libroId={lectura.libro.id} gestor={gestor} bloques={bloques} /> }} />
      <ReproductorEnPantalla titulo={lectura.libro.titulo} portadaUri={portadaUri} reproductor={activa.reproductor}
        musica={{ fallo: falloMusica, abrir: () => { cambiarMusicaAbierta(true); } }} />
      <VentanaDeMusica visible={musicaAbierta} control={activa.control} alCerrar={() => { cambiarMusicaAbierta(false); }} />
    </>
  );
}

function LibroEnReproduccion({ libroId, aplicacion }: { libroId: string; aplicacion: AplicacionLista }) {
  const { biblioteca, bloques, api, preferenciasReproduccion, sonido } = aplicacion;
  const cargar = useCallback(async (): Promise<CargaDelLibro> => ({
    lectura: await leerLibroParaReproducir(libroId, { ...biblioteca, ...bloques }, api),
    velocidad: await preferenciasReproduccion.obtenerVelocidad(),
    sonido: await sonido.obtenerSonido(),
  }), [libroId, biblioteca, bloques, api, preferenciasReproduccion, sonido]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  if (carga.estado === "cargando") return <Pantalla><EstadoCargando mensaje="Abriendo el libro…" /></Pantalla>;
  if (carga.estado === "error") return <Pantalla><EstadoError mensaje="No se pudo abrir el libro." reintentar={reintentar} /></Pantalla>;
  const { lectura, velocidad, sonido: ajustesDeSonido } = carga.datos;
  if (lectura === null) return <Pantalla><EstadoVacio titulo="Libro no disponible" mensaje="Vuelve a la Biblioteca para abrir otro libro." /></Pantalla>;
  if (lectura.plan === null || lectura.plan.secciones.every((seccion) => seccion.bloques.length === 0)) return (
    <Pantalla>
      <EstadoVacio titulo={lectura.libro.titulo} mensaje="Todavía no hay partes para escuchar. Conecta el servidor y vuelve a abrir el libro." />
    </Pantalla>
  );
  return <SesionDeEscucha lectura={{ ...lectura, plan: lectura.plan }} velocidad={velocidad} sonido={ajustesDeSonido} aplicacion={aplicacion} />;
}

export default function RutaReproductor() {
  const { libroId } = useLocalSearchParams();
  const aplicacion = usarAplicacion();
  const id = identificador.safeParse(libroId);
  if (!id.success) return <Pantalla><EstadoError mensaje="No se reconoce el libro. Ábrelo desde la Biblioteca." /></Pantalla>;
  if (aplicacion.estado === "cargando") return <Pantalla><EstadoCargando /></Pantalla>;
  if (aplicacion.estado === "error") return <Pantalla><EstadoError mensaje="No se pudo abrir la Biblioteca." reintentar={aplicacion.reintentar} /></Pantalla>;
  return <LibroEnReproduccion libroId={id.data} aplicacion={aplicacion} />;
}
