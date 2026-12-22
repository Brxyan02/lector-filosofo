import { useRouter } from "expo-router";
import { useCallback } from "react";
import type { RepositorioBiblioteca } from "@/dominio/biblioteca";
import { usarAplicacion } from "@/estado/aplicacion";
import { usarCargaEnFoco } from "@/estado/carga-en-foco";
import { Boton, EstadoCargando, EstadoError, EstadoVacio, Pantalla, Tarjeta, Texto } from "@/ui";

function LibrosLocales({ biblioteca }: { biblioteca: RepositorioBiblioteca }) {
  const router = useRouter();
  const cargar = useCallback(() => biblioteca.listarResumenes(), [biblioteca]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  if (carga.estado === "cargando") return <EstadoCargando mensaje="Cargando biblioteca…" />;
  if (carga.estado === "error") return <EstadoError mensaje="No se pudo leer la biblioteca local." reintentar={reintentar} />;
  if (carga.datos.length === 0) return <EstadoVacio titulo="Aún no hay libros" mensaje="Añade tu primer PDF para empezar." />;

  return carga.datos.map(({ libro, incluidos, narrados, avance, ordenCapituloAvance }) => (
    <Tarjeta key={libro.id}>
      <Texto variante="titulo">{libro.titulo}</Texto>
      <Texto variante="secundario">{narrados} de {incluidos} capítulos narrados</Texto>
      <Texto variante="secundario">{avance === null || ordenCapituloAvance === null ? "Sin avance guardado"
        : <>Capítulo {ordenCapituloAvance + 1}, párrafo {avance.parrafo + 1}, segundo {Math.floor(avance.segundo)}</>}</Texto>
      <Boton
        etiqueta="Abrir en el reproductor"
        accesibilidad={`Abrir ${libro.titulo} en el reproductor`}
        variante="secundario"
        alPulsar={() => { router.push({ pathname: "/reproductor/[libroId]", params: { libroId: libro.id } }); }}
      />
    </Tarjeta>
  ));
}

export default function Biblioteca() {
  const aplicacion = usarAplicacion();
  const router = useRouter();
  return (
    <Pantalla>
      {aplicacion.estado === "cargando" && <EstadoCargando />}
      {aplicacion.estado === "error" && <EstadoError mensaje="No se pudo abrir la biblioteca." reintentar={aplicacion.reintentar} />}
      {aplicacion.estado === "lista" && (
        <>
          {!aplicacion.vinculado && (
            <Tarjeta>
              <Texto variante="titulo">Dispositivo no vinculado</Texto>
              <Texto>Vincula el dispositivo con tu PC para añadir libros y generar narraciones.</Texto>
              <Boton etiqueta="Ir a Ajustes" alPulsar={() => { router.push("/ajustes"); }} />
            </Tarjeta>
          )}
          <Boton etiqueta="Añadir libro" variante="secundario" alPulsar={() => { router.push("/anadir"); }} />
          {aplicacion.vinculado && <Boton etiqueta="Ajustes" variante="secundario" alPulsar={() => { router.push("/ajustes"); }} />}
          <LibrosLocales biblioteca={aplicacion.biblioteca} />
        </>
      )}
    </Pantalla>
  );
}
