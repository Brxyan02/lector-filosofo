import { ErrorDeNegocio } from "../../nucleo/index.ts";
import { FalloNarracion, type MotorVoz } from "../dominio/narracion.ts";
import type { archivos } from "../infraestructura/audio.ts";
import type { trabajos } from "../infraestructura/trabajos.ts";

export function crearCola(
  registro: ReturnType<typeof trabajos>,
  audio: ReturnType<typeof archivos>,
  abrirMotor: MotorVoz,
) {
  let activo: { id: string; control: AbortController } | undefined;
  let cerrada = false;
  let pendiente = Promise.resolve();

  async function ejecutar(id: string, señal: AbortSignal) {
    const { trabajo, libroId } = registro.consultar(id);
    const textos = registro.capitulo(trabajo.capituloId);
    const destino = audio.preparar(id, señal);
    if (trabajo.parrafosHechos < textos.length) {
      const motor = abrirMotor(registro.buscarVoz(trabajo.vozId), señal);
      try {
        for (const [i, texto] of textos.entries()) {
          if (i < trabajo.parrafosHechos) continue;
          señal.throwIfAborted();
          let segundos: number;
          try {
            segundos = await destino.parrafo(i + 1, texto, motor);
          } catch {
            señal.throwIfAborted();
            segundos = await destino.parrafo(i + 1, texto, motor);
          }
          señal.throwIfAborted();
          registro.guardar(id, i + 1, segundos);
        }
      } finally {
        await motor.cerrar?.();
      }
    }
    señal.throwIfAborted();
    await destino.comprimir(textos.length);
    señal.throwIfAborted();
    registro.consultar(id);
    registro.finalizar(id, "terminado", null, destino.publicar(libroId, trabajo));
  }

  async function procesar() {
    while (!cerrada) {
      const id = registro.siguiente();
      if (!id) return;
      const control = new AbortController();
      activo = { id, control };
      try {
        await ejecutar(id, control.signal);
      } catch (error) {
        if (!control.signal.aborted) {
          const motivo = error instanceof FalloNarracion || error instanceof ErrorDeNegocio
            ? error.message : "No se pudo generar el audio";
          registro.finalizar(id, "fallido", motivo, null);
        }
      } finally {
        activo = undefined;
      }
    }
  }

  function despertar() {
    if (!activo) pendiente = procesar();
  }

  return {
    arrancar() {
      registro.reanudar();
      despertar();
    },
    solicitar(cuerpo: unknown) {
      const trabajo = registro.crear(cuerpo);
      despertar();
      return trabajo;
    },
    cancelar(id: string) {
      registro.consultar(id);
      if (!registro.finalizar(id, "cancelado", null, null)) {
        throw new ErrorDeNegocio(409, "trabajo-finalizado", "El trabajo ya finalizó");
      }
      if (activo?.id === id) activo.control.abort();
      return registro.consultar(id).trabajo;
    },
    cerrar() {
      cerrada = true;
      activo?.control.abort();
      return pendiente;
    },
  };
}
