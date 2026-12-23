import type { Cancion } from "@lector/contratos";
import type { ClienteApi } from "../api";
import { mensajeDeMusica, type ServicioDeMusica } from "./musica";

export interface EstadoDeMusica {
  canciones: readonly Cancion[] | null;
  elegida: Cancion | null;
  ocupado: "subiendo" | "borrando" | "eligiendo" | null;
  error: string | null;
  aviso: string | null;
}

export interface OpcionesControlDeMusica {
  libroId: string;
  servicio: ServicioDeMusica;
  api: Pick<ClienteApi, "listarCanciones" | "subirCancion"> | null;
  musica: { usarCancion(uri: string | null): void };
  seleccionar(): Promise<{ nombre: string; contenido: ArrayBuffer } | null>;
}

export function crearControlDeMusica(opciones: OpcionesControlDeMusica) {
  const { libroId, servicio, api, musica } = opciones;
  let estado: EstadoDeMusica = { canciones: null, elegida: null, ocupado: null, error: null, aviso: null };
  const observadores = new Set<() => void>();

  function cambiar(parcial: Partial<EstadoDeMusica>) {
    estado = { ...estado, ...parcial };
    for (const avisar of observadores) avisar();
  }

  async function listar() {
    if (api === null) {
      cambiar({ canciones: [], error: "Vincula el dispositivo en Ajustes para ver las canciones del servidor." });
      return;
    }
    try {
      cambiar({ canciones: await api.listarCanciones(), error: null });
    } catch {
      cambiar({ canciones: [], error: "No se pudo cargar la lista de canciones. Comprueba que el servidor esté activo." });
    }
  }

  async function ejecutar(tipo: NonNullable<EstadoDeMusica["ocupado"]>, accion: () => Promise<void>) {
    if (estado.ocupado !== null) return;
    cambiar({ ocupado: tipo, error: null });
    try {
      await accion();
    } finally {
      cambiar({ ocupado: null });
    }
  }

  return {
    leer: () => estado,
    suscribir: (avisar: () => void) => {
      observadores.add(avisar);
      return () => { observadores.delete(avisar); };
    },
    async cargar() {
      try {
        cambiar({ elegida: await servicio.elegida(libroId) });
      } catch {
        cambiar({ elegida: null });
      }
      await listar();
    },
    elegir: (cancion: Cancion | null) => ejecutar("eligiendo", async () => {
      try {
        const resultado = await servicio.elegir(libroId, cancion);
        musica.usarCancion(resultado.uri);
        cambiar({ elegida: cancion, aviso: resultado.aviso });
      } catch {
        cambiar({ error: "No se pudo guardar la elección de música. Inténtalo de nuevo." });
      }
    }),
    subir: () => ejecutar("subiendo", async () => {
      try {
        const archivo = await opciones.seleccionar();
        if (archivo === null) return;
        if (api === null) {
          cambiar({ error: "Vincula el dispositivo en Ajustes para subir canciones." });
          return;
        }
        await api.subirCancion(archivo.nombre, archivo.contenido);
        await listar();
      } catch (error) {
        cambiar({ error: mensajeDeMusica(error, "No se pudo subir la canción. Inténtalo de nuevo.") });
      }
    }),
    borrar: (cancion: Cancion) => ejecutar("borrando", async () => {
      try {
        await servicio.eliminarCancion(cancion.id);
        if (estado.elegida?.id === cancion.id) {
          musica.usarCancion(null);
          cambiar({ elegida: null, aviso: null });
        }
        await listar();
      } catch (error) {
        cambiar({ error: mensajeDeMusica(error, "No se pudo borrar la canción. Inténtalo de nuevo.") });
      }
    }),
    descartarError: () => { cambiar({ error: null }); },
  };
}

export type ControlDeMusica = ReturnType<typeof crearControlDeMusica>;
