import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { archivosBloques } from "@/datos/archivos-bloques";
import { crearFuenteDeBloques } from "@/datos/fuente-de-bloques";
import { crearMotorExpoAudio } from "@/datos/motor-expo-audio";
import { leerLibroParaReproducir } from "@/datos/reproduccion-local";
import { crearGestorDescargasBloques } from "@/dominio/descargas-bloques";
import { crearReproductor, type Reproductor, type Velocidad } from "@/dominio/reproductor";
import { identificador } from "@/dominio/validacion";
import { usarAplicacion } from "@/estado/aplicacion";
import { usarCargaEnFoco } from "@/estado/carga-en-foco";
import { EstadoCargando, EstadoError, EstadoVacio, Pantalla } from "@/ui";
import { ReproductorEnPantalla } from "@/ui/reproductor";

type AplicacionLista = Extract<ReturnType<typeof usarAplicacion>, { estado: "lista" }>;
type Lectura = NonNullable<Awaited<ReturnType<typeof leerLibroParaReproducir>>>;
type LecturaConPlan = Lectura & { plan: NonNullable<Lectura["plan"]> };

interface CargaDelLibro {
  lectura: Awaited<ReturnType<typeof leerLibroParaReproducir>>;
  velocidad: Velocidad;
}

function SesionDeEscucha({ lectura, velocidad, aplicacion }: {
  lectura: LecturaConPlan;
  velocidad: Velocidad;
  aplicacion: AplicacionLista;
}) {
  const { biblioteca, bloques, api, preferenciasReproduccion } = aplicacion;
  const [reproductor, cambiarReproductor] = useState<Reproductor | null>(null);
  useEffect(() => {
    const gestor = crearGestorDescargasBloques({ api, archivos: archivosBloques, repositorio: bloques });
    const sesion = crearReproductor({
      libro: { id: lectura.libro.id, titulo: lectura.libro.titulo },
      plan: lectura.plan,
      partes: lectura.partes,
      avance: lectura.avance,
      velocidad,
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
      guardarAvance: (avance) => biblioteca.guardarAvance(avance),
      guardarVelocidad: (ritmo) => preferenciasReproduccion.guardarVelocidad(ritmo),
    });
    cambiarReproductor(sesion);
    void gestor.reconciliar(lectura.libro.id).then(() => sesion.abrir());
    return () => { sesion.cerrar(); };
  }, [lectura, velocidad, api, biblioteca, bloques, preferenciasReproduccion]);
  if (reproductor === null) return <Pantalla><EstadoCargando mensaje="Preparando el reproductor…" /></Pantalla>;
  return <ReproductorEnPantalla titulo={lectura.libro.titulo} portadaUri={null} reproductor={reproductor} />;
}

function LibroEnReproduccion({ libroId, aplicacion }: { libroId: string; aplicacion: AplicacionLista }) {
  const { biblioteca, bloques, api, preferenciasReproduccion } = aplicacion;
  const cargar = useCallback(async (): Promise<CargaDelLibro> => ({
    lectura: await leerLibroParaReproducir(libroId, { ...biblioteca, ...bloques }, api),
    velocidad: await preferenciasReproduccion.obtenerVelocidad(),
  }), [libroId, biblioteca, bloques, api, preferenciasReproduccion]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  if (carga.estado === "cargando") return <Pantalla><EstadoCargando mensaje="Abriendo el libro…" /></Pantalla>;
  if (carga.estado === "error") return <Pantalla><EstadoError mensaje="No se pudo abrir el libro." reintentar={reintentar} /></Pantalla>;
  const { lectura, velocidad } = carga.datos;
  if (lectura === null) return <Pantalla><EstadoVacio titulo="Libro no disponible" mensaje="Vuelve a la Biblioteca para abrir otro libro." /></Pantalla>;
  if (lectura.plan === null || lectura.plan.secciones.every((seccion) => seccion.bloques.length === 0)) return (
    <Pantalla>
      <EstadoVacio titulo={lectura.libro.titulo} mensaje="Todavía no hay partes para escuchar. Conecta el servidor y vuelve a abrir el libro." />
    </Pantalla>
  );
  return <SesionDeEscucha lectura={{ ...lectura, plan: lectura.plan }} velocidad={velocidad} aplicacion={aplicacion} />;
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
