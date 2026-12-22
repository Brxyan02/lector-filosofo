import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { crearMotorExpoAudio } from "@/datos/motor-expo-audio";
import { leerAudioGuardado, leerLibroParaReproducir } from "@/datos/reproduccion-local";
import { crearReproductor, type Reproductor, type Velocidad } from "@/dominio/reproductor";
import { identificador } from "@/dominio/validacion";
import { usarAplicacion } from "@/estado/aplicacion";
import { usarCargaEnFoco } from "@/estado/carga-en-foco";
import { Boton, EstadoCargando, EstadoError, EstadoVacio, Pantalla } from "@/ui";
import { ReproductorEnPantalla } from "@/ui/reproductor";

type AplicacionLista = Extract<ReturnType<typeof usarAplicacion>, { estado: "lista" }>;

interface CargaDelLibro {
  lectura: Awaited<ReturnType<typeof leerLibroParaReproducir>>;
  velocidad: Velocidad;
}

function SesionDeEscucha({ lectura, capituloInicial, velocidad, biblioteca, preferenciasReproduccion }: {
  lectura: NonNullable<CargaDelLibro["lectura"]>;
  capituloInicial: string;
  velocidad: CargaDelLibro["velocidad"];
  biblioteca: AplicacionLista["biblioteca"];
  preferenciasReproduccion: AplicacionLista["preferenciasReproduccion"];
}) {
  const [reproductor, cambiarReproductor] = useState<Reproductor | null>(null);
  const router = useRouter();
  useEffect(() => {
    const sesion = crearReproductor({
      ...lectura, capituloInicial, velocidad, reloj: Date.now, motor: crearMotorExpoAudio(),
      obtenerAudio: (capitulo) => leerAudioGuardado(biblioteca, capitulo.id),
      guardarAvance: (avance) => biblioteca.guardarAvance(avance),
      guardarVelocidad: (ritmo) => preferenciasReproduccion.guardarVelocidad(ritmo),
    });
    cambiarReproductor(sesion);
    void sesion.abrir();
    return () => { sesion.cerrar(); };
  }, [lectura, capituloInicial, velocidad, biblioteca, preferenciasReproduccion]);
  if (reproductor === null) return <Pantalla><EstadoCargando mensaje="Preparando el reproductor…" /></Pantalla>;
  return (
    <ReproductorEnPantalla
      titulo={lectura.libro.titulo}
      capitulos={lectura.capitulos}
      reproductor={reproductor}
      irADescargar={(capituloId) => { router.push({ pathname: "/revisar/[libroId]", params: { libroId: lectura.libro.id, capituloId } }); }}
    />
  );
}

function LibroEnReproduccion({ libroId, aplicacion }: { libroId: string; aplicacion: AplicacionLista }) {
  const { biblioteca, api, preferenciasReproduccion } = aplicacion;
  const router = useRouter();
  const cargar = useCallback(async (): Promise<CargaDelLibro> => ({
    lectura: await leerLibroParaReproducir(libroId, biblioteca, api),
    velocidad: await preferenciasReproduccion.obtenerVelocidad(),
  }), [libroId, biblioteca, api, preferenciasReproduccion]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  if (carga.estado === "cargando") return <Pantalla><EstadoCargando mensaje="Abriendo el libro…" /></Pantalla>;
  if (carga.estado === "error") return <Pantalla><EstadoError mensaje="No se pudo abrir el libro." reintentar={reintentar} /></Pantalla>;
  const { lectura, velocidad } = carga.datos;
  if (lectura === null) return <Pantalla><EstadoVacio titulo="Libro no disponible" mensaje="Vuelve a la Biblioteca para abrir otro libro." /></Pantalla>;
  if (lectura.capituloInicial === undefined) return (
    <Pantalla>
      <EstadoVacio titulo={lectura.libro.titulo} mensaje="Todavía no hay capítulos para escuchar. Revisa el libro para prepararlos." />
      <Boton etiqueta="Revisar el libro" alPulsar={() => { router.push({ pathname: "/revisar/[libroId]", params: { libroId } }); }} />
    </Pantalla>
  );
  return <SesionDeEscucha {...{ lectura, velocidad, biblioteca, preferenciasReproduccion }} capituloInicial={lectura.capituloInicial} />;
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
