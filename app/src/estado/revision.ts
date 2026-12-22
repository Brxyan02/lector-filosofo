import type { Libro, Voz } from "@lector/contratos";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import type { ClienteApi } from "@/api";
import { archivosAudio } from "@/datos/archivos-audio";
import type { CapituloLocal, Descarga, RepositorioBiblioteca } from "@/dominio/biblioteca";
import { crearGestorDescargas } from "@/dominio/descargas";
import { mensajeError } from "@/dominio/importacion";
import { crearRevision, trabajoActivo } from "@/dominio/revision";
import { guardarCapitulos } from "@/dominio/sincronizacion";

interface DatosRevision {
  libro: Libro | null;
  capitulos: CapituloLocal[];
  descargas: ReadonlyMap<string, Descarga[]>;
}

const intervaloProgresoMs = 4_000;

export function usarRevision(libroId: string, api: ClienteApi | null, biblioteca: RepositorioBiblioteca) {
  const [datos, cambiarDatos] = useState<DatosRevision | null>(null);
  const [voces, cambiarVoces] = useState<Voz[] | null>(null);
  const [error, cambiarError] = useState<string | null>(null);
  const [errorProgreso, cambiarErrorProgreso] = useState<string | null>(null);
  const [operacion, cambiarOperacion] = useState<string | null>(null);
  const [intento, cambiarIntento] = useState(0);
  const [actualizando, cambiarActualizando] = useState(false);
  const actuando = useRef(false);
  const cargando = useRef(false);
  const foco = useRef<AbortSignal | null>(null);
  const consulta = useRef<Promise<void> | null>(null);
  const hayTrabajos = useRef(false);

  const revision = useMemo(() => api === null ? null : crearRevision(api, biblioteca), [api, biblioteca]);
  const descargas = useMemo(() => crearGestorDescargas(api, archivosAudio, biblioteca), [api, biblioteca]);

  const leer = useCallback(async (signal: AbortSignal) => {
    const libro = await biblioteca.obtenerLibro(libroId);
    const capitulos = await biblioteca.listarCapitulos(libroId);
    const archivos = new Map<string, Descarga[]>();
    for (const capitulo of capitulos) {
      const descargas = await biblioteca.listarDescargas(capitulo.id);
      if (descargas.length > 0) archivos.set(capitulo.id, descargas);
    }
    if (!signal.aborted) {
      hayTrabajos.current = capitulos.some(({ estadoNarracion }) => trabajoActivo(estadoNarracion));
      cambiarDatos({ libro, capitulos, descargas: archivos });
    }
  }, [biblioteca, libroId]);

  useFocusEffect(useCallback(() => {
    const control = new AbortController();
    const { signal } = control;
    const vigente = () => !signal.aborted;
    foco.current = signal;
    cargando.current = true;
    cambiarActualizando(true);
    cambiarError(null);
    cambiarErrorProgreso(null);
    const cargar = async () => {
      for (const capitulo of await biblioteca.listarCapitulos(libroId)) {
        if (!vigente()) return;
        for (const descarga of await biblioteca.listarDescargas(capitulo.id)) {
          if (descarga.estado === "descargando") await descargas.reconciliar(descarga.narracionId);
        }
      }
      await leer(signal);
      if (api === null || !vigente()) return;
      const [libro, listaVoces] = await Promise.allSettled([
        api.obtenerLibro(libroId, signal).then(async (libro) => {
          if (!vigente()) return;
          if (libro.id !== libroId) throw new Error("El servidor devolvió otro libro.");
          await biblioteca.guardarLibro(libro);
          if (libro.estado === "por-revisar" || libro.estado === "listo") {
            const capitulos = await api.listarCapitulos(libroId);
            if (vigente()) await guardarCapitulos(biblioteca, libroId, capitulos, signal);
          }
        }),
        api.listarVoces(),
      ]);
      if (!vigente()) return;
      if (listaVoces.status === "fulfilled") cambiarVoces(listaVoces.value);
      if (libro.status === "rejected") throw libro.reason as unknown;
      if (listaVoces.status === "rejected") throw listaVoces.reason as unknown;
    };

    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const progreso = async () => {
      if (!vigente() || revision === null || actuando.current || cargando.current || !hayTrabajos.current) return;
      try {
        await revision.consultarTrabajos(libroId, signal);
        if (vigente()) cambiarErrorProgreso(null);
      } catch (fallo) {
        if (vigente()) cambiarErrorProgreso(mensajeError(fallo, "No se pudo consultar el progreso. Comprueba el PC; se reintentará automáticamente."));
      } finally {
        if (vigente()) await leer(signal);
      }
    };
    const programar = () => {
      if (!vigente() || revision === null) return;
      temporizador = setTimeout(() => {
        const siguiente = progreso().catch(() => {
          if (vigente()) cambiarErrorProgreso("No se pudo leer el progreso local. Actualiza la revisión.");
        }).finally(() => {
          if (consulta.current === siguiente) consulta.current = null;
          programar();
        });
        consulta.current = siguiente;
      }, intervaloProgresoMs);
    };

    void cargar().catch((fallo: unknown) => {
      if (vigente()) cambiarError(mensajeError(fallo, "No se pudo cargar la revisión completa. Comprueba el servidor y vuelve a intentarlo."));
    }).finally(async () => {
      if (!vigente()) return;
      try {
        await leer(signal);
      } catch {
        if (vigente()) cambiarError("No se pudo leer la revisión local. Vuelve a intentarlo.");
      } finally {
        if (vigente()) {
          cargando.current = false;
          cambiarActualizando(false);
          programar();
        }
      }
    });
    return () => { control.abort(); clearTimeout(temporizador); foco.current = null; };
  }, [api, biblioteca, descargas, intento, leer, libroId, revision]));

  const ejecutar = (aviso: string, accion: () => Promise<unknown>, alternativo: string) => {
    const signal = foco.current;
    if (actuando.current || cargando.current || signal === null) return;
    actuando.current = true;
    cambiarOperacion(aviso);
    cambiarError(null);
    void Promise.resolve(consulta.current).then(async () => {
      if (!signal.aborted) await accion();
    }).catch((fallo: unknown) => {
      if (!signal.aborted) cambiarError(mensajeError(fallo, alternativo));
    }).finally(async () => {
      try {
        const actual = foco.current;
        if (actual !== null) await leer(actual);
      } catch {
        cambiarError("No se pudo leer la revisión local. Vuelve a intentarlo.");
      } finally {
        actuando.current = false;
        cambiarOperacion(null);
      }
    });
  };

  return {
    datos, voces: api === null ? null : voces, error, errorProgreso, operacion, actualizando, revision, descargas, ejecutar,
    conTrabajosActivos: datos?.capitulos.some(({ estadoNarracion }) => trabajoActivo(estadoNarracion)) ?? false,
    actualizar: () => { if (!actuando.current && !cargando.current) cambiarIntento((valor) => valor + 1); },
  };
}
