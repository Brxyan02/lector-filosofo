import type { TrabajoNarracion } from "@lector/contratos";
import { ErrorApi, type ClienteApi } from "../api";
import type { CapituloLocal, RepositorioBiblioteca } from "./biblioteca";
import { identificador } from "./validacion";

const caracteresPorSegundoDeAudio = 15;
const segundosDeProcesoPorSegundoDeAudio = 5;
const pausaPorParrafoEnSegundos = 0.8;

type ApiRevision = Pick<ClienteApi, "crearNarracion" | "obtenerNarracion" | "cancelarNarracion" | "establecerInclusion">;

export function trabajoActivo(estado: CapituloLocal["estadoNarracion"]) {
  return estado === "en-cola" || estado === "en-curso";
}

export function capitulosPorNarrar(capitulos: readonly CapituloLocal[]) {
  return capitulos.filter(({ incluido, estadoNarracion }) => incluido && estadoNarracion !== "terminado" && !trabajoActivo(estadoNarracion));
}

export function estimarMinutosNarracion(capitulos: readonly { parrafos: readonly string[] }[]) {
  const audio = capitulos.reduce((total, { parrafos }) =>
    total + parrafos.reduce((caracteres, texto) => caracteres + texto.length, 0) / caracteresPorSegundoDeAudio
    + Math.max(0, parrafos.length - 1) * pausaPorParrafoEnSegundos, 0);
  return Math.ceil(audio * segundosDeProcesoPorSegundoDeAudio / 60);
}

export function crearRevision(api: ApiRevision, biblioteca: RepositorioBiblioteca) {
  async function obtenerCapitulo(capituloId: string) {
    const capitulo = await biblioteca.obtenerCapitulo(capituloId);
    if (capitulo === null) throw new ErrorApi("no-encontrado", "El capítulo no está en la biblioteca.");
    return capitulo;
  }

  async function registrar(capitulo: CapituloLocal, trabajo: TrabajoNarracion, esperado?: string) {
    if (trabajo.capituloId !== capitulo.id || (esperado !== undefined && trabajo.id !== esperado)) {
      throw new ErrorApi("RESPUESTA_INVALIDA", "El trabajo devuelto no corresponde al capítulo.");
    }
    identificador.parse(trabajo.id);
    if (trabajo.estado === "terminado" && trabajo.audio?.duracionesParrafos.length !== capitulo.parrafos.length) {
      throw new ErrorApi("RESPUESTA_INVALIDA", "La narración no tiene la información de audio esperada.");
    }
    await biblioteca.guardarTrabajo(trabajo);
  }

  return {
    async incluir(capituloId: string, incluido: boolean) {
      const capitulo = await obtenerCapitulo(capituloId);
      const actualizado = await api.establecerInclusion(capituloId, { incluido });
      if (actualizado !== undefined && (actualizado.id !== capituloId || actualizado.libroId !== capitulo.libroId)) {
        throw new ErrorApi("RESPUESTA_INVALIDA", "El servidor devolvió otro capítulo.");
      }
      const motivoOmitido = incluido ? null : capitulo.motivoOmitido ?? "Excluido en la revisión";
      await biblioteca.guardarMetadatosCapitulo({ ...capitulo, ...(actualizado ?? { incluido, motivoOmitido }) });
    },
    async narrar(libroId: string, vozId: string) {
      for (const capitulo of capitulosPorNarrar(await biblioteca.listarCapitulos(libroId))) {
        const trabajo = await api.crearNarracion({ capituloId: capitulo.id, vozId: identificador.parse(vozId) });
        await registrar(capitulo, trabajo);
      }
    },
    async consultarTrabajos(libroId: string, signal?: AbortSignal) {
      const fallos: unknown[] = [];
      for (const capitulo of await biblioteca.listarCapitulos(libroId)) {
        if (signal?.aborted) return;
        const id = capitulo.trabajo?.id;
        if (id === undefined || !trabajoActivo(capitulo.estadoNarracion)) continue;
        try {
          const trabajo = await api.obtenerNarracion(id, signal);
          if (signal?.aborted) return;
          await registrar(capitulo, trabajo, id);
        } catch (error) {
          if (signal?.aborted) return;
          fallos.push(error);
        }
      }
      if (fallos.length > 0) throw fallos[0];
    },
    async cancelar(id: string, capituloId: string) {
      const capitulo = await obtenerCapitulo(capituloId);
      if (capitulo.trabajo?.id !== id) throw new ErrorApi("no-encontrado", "El trabajo ya no está en la revisión.");
      const trabajo = await api.cancelarNarracion(id) ?? await api.obtenerNarracion(id);
      await registrar(capitulo, trabajo, id);
    },
  };
}
