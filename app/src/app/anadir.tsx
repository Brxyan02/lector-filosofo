import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClienteApi } from "@/api";
import { seleccionarPdf } from "@/datos/seleccionar-pdf";
import type { RepositorioBiblioteca } from "@/dominio/biblioteca";
import { esperarProcesamiento, mensajeError, resultadoImportacion } from "@/dominio/importacion";
import { usarAplicacion } from "@/estado/aplicacion";
import { Boton, EstadoCargando, EstadoError, Pantalla, Tarjeta, Texto, TituloSeccion } from "@/ui";

function ImportarPdf({ api, biblioteca }: { api: ClienteApi; biblioteca: RepositorioBiblioteca }) {
  const router = useRouter();
  const { elegir } = useLocalSearchParams();
  const intento = useRef<AbortController | null>(null);
  const [fase, cambiarFase] = useState<"seleccionando" | "subiendo" | "procesando" | null>(null);
  const [error, cambiarError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => () => { intento.current?.abort(); }, []));

  const importar = () => {
    if (intento.current !== null) return;
    const control = new AbortController();
    intento.current = control;
    cambiarError(null);
    cambiarFase("seleccionando");
    const cancelado = () => control.signal.aborted;
    const ejecutar = async () => {
      const pdf = await seleccionarPdf();
      if (pdf === null || cancelado()) {
        if (elegir === "1" && !cancelado()) router.back();
        return;
      }
      cambiarFase("subiendo");
      const creado = await api.crearLibro(pdf.nombre, pdf.contenido);
      await biblioteca.guardarLibro(creado);
      if (cancelado()) return;
      cambiarFase("procesando");
      const resultado = await esperarProcesamiento(api, creado.id, { signal: control.signal });
      await biblioteca.guardarLibro(resultado);
      if (cancelado()) return;
      const desenlace = resultadoImportacion(resultado);
      if (desenlace.tipo === "rechazado") {
        cambiarError(desenlace.mensaje);
        return;
      }
      router.dismissTo("/");
    };
    void ejecutar().catch((fallo: unknown) => {
      if (!control.signal.aborted) cambiarError(mensajeError(fallo, "No se pudo preparar el PDF. Comprueba la conexión con tu PC e inténtalo de nuevo."));
    }).finally(() => {
      if (intento.current === control) intento.current = null;
      cambiarFase(null);
    });
  };

  const automatico = useRef(elegir === "1");
  useEffect(() => {
    if (!automatico.current) return;
    automatico.current = false;
    importar();
  });

  return (
    <>
      <Tarjeta>
        <TituloSeccion>Elige un archivo PDF</TituloSeccion>
        <Texto variante="secundario">Debe tener texto seleccionable y pesar como máximo 50 MB.</Texto>
        <Boton etiqueta="Seleccionar PDF" icono="upload-file" deshabilitado={fase !== null} alPulsar={importar} />
      </Tarjeta>
      {fase === "seleccionando" && <EstadoCargando mensaje="Abriendo el selector de archivos…" />}
      {fase === "subiendo" && <EstadoCargando mensaje="Enviando el PDF al PC…" />}
      {fase === "procesando" && (
        <Tarjeta>
          <EstadoCargando mensaje="El PC está preparando el libro…" />
          <Texto variante="secundario">Puedes dejar de esperar y volver a Biblioteca. El PC seguirá procesando el PDF.</Texto>
          <Boton etiqueta="Volver a Biblioteca" variante="secundario" alPulsar={() => {
            intento.current?.abort();
            router.back();
          }} />
        </Tarjeta>
      )}
      {error !== null && <EstadoError mensaje={error} />}
    </>
  );
}

export default function AnadirLibro() {
  const aplicacion = usarAplicacion();
  const router = useRouter();
  return (
    <Pantalla>
      {aplicacion.estado === "cargando" && <EstadoCargando />}
      {aplicacion.estado === "error" && <EstadoError mensaje="No se pudo abrir la biblioteca." reintentar={aplicacion.reintentar} />}
      {aplicacion.estado === "lista" && (aplicacion.api === null ? (
        <Tarjeta>
          <TituloSeccion>Vincula tu PC para añadir libros</TituloSeccion>
          <Texto variante="secundario">Abre Ajustes y vincula el dispositivo antes de elegir un PDF.</Texto>
          <Boton etiqueta="Ir a Ajustes" alPulsar={() => { router.push("/ajustes"); }} />
        </Tarjeta>
      ) : <ImportarPdf api={aplicacion.api} biblioteca={aplicacion.biblioteca} />)}
    </Pantalla>
  );
}
