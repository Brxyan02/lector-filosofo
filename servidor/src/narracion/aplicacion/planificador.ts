import { ErrorDeNegocio } from "../../nucleo/index.ts";
import { FalloNarracion, motivoMemoria, type MotorVoz } from "../dominio/narracion.ts";
import type { archivos } from "../infraestructura/audio.ts";
import type { bloques } from "../infraestructura/bloques.ts";
import type { voces } from "../infraestructura/voces.ts";

const motivoGenerico = "No se pudo generar el audio";

const esMemoria = (error: unknown) => error instanceof FalloNarracion && error.message === motivoMemoria;

export function crearPlanificador(
  registro: ReturnType<typeof bloques>,
  catalogo: ReturnType<typeof voces>,
  audio: ReturnType<typeof archivos>,
  abrirMotor: MotorVoz,
  reloj: () => Date,
) {
  let activo: AbortController | undefined;
  let cerrada = false;
  let pendiente = Promise.resolve();

  async function ejecutar(id: string, señal: AbortSignal) {
    const datos = registro.datosDeGeneracion(id);
    const voz = catalogo.buscar(datos.vozId);
    const destino = audio.preparar(datos.libroId, id, señal);
    if (datos.vozAnterior !== null && datos.vozAnterior !== voz.id) {
      registro.descartarProgreso(id);
      audio.descartar(datos.libroId, id);
    }
    registro.fijarVoz(id, voz.id);
    const guardados = registro.segundosHechos(id);
    let hechos = 0;
    while (hechos < guardados.length && audio.existeParrafo(datos.libroId, id, hechos + 1)) hechos++;
    registro.recortarProgreso(id, hechos);

    let motor: ReturnType<MotorVoz> | undefined;
    const cerrarMotor = async () => {
      const abierto = motor;
      motor = undefined;
      await abierto?.cerrar?.();
    };
    const narrar = async (numero: number, texto: string) => {
      motor ??= abrirMotor(voz, señal);
      try {
        return await destino.parrafo(numero, texto, motor);
      } catch (primero) {
        señal.throwIfAborted();
        await cerrarMotor();
        motor = abrirMotor(voz, señal);
        try {
          return await destino.parrafo(numero, texto, motor);
        } catch (segundo) {
          throw esMemoria(primero) ? primero : segundo;
        }
      }
    };

    try {
      for (const [i, texto] of datos.textos.entries()) {
        if (i < hechos) continue;
        señal.throwIfAborted();
        const segundos = await narrar(i + 1, texto);
        señal.throwIfAborted();
        registro.guardarParrafo(id, i + 1, segundos);
      }
    } finally {
      await cerrarMotor();
    }
    señal.throwIfAborted();
    await destino.comprimir(datos.textos.length);
    señal.throwIfAborted();
    destino.publicar();
    registro.marcarListo(id);
  }

  async function procesar() {
    while (!cerrada) {
      const id = registro.siguiente();
      if (!id) return;
      const control = new AbortController();
      activo = control;
      try {
        await ejecutar(id, control.signal);
      } catch (error) {
        if (!control.signal.aborted) {
          const motivo = error instanceof FalloNarracion || error instanceof ErrorDeNegocio
            ? error.message : motivoGenerico;
          registro.marcarFallido(id, motivo);
        }
      } finally {
        activo = undefined;
      }
    }
  }

  function despertar() {
    if (!activo && !cerrada) pendiente = procesar();
  }

  function reevaluar() {
    for (const { libroId, bloqueId } of registro.reevaluar()) audio.descartar(libroId, bloqueId);
    despertar();
  }

  const plan = (libroId: string) =>
    registro.plan(libroId, bloqueId => audio.tamano(libroId, bloqueId), catalogo.primera());

  return {
    arrancar() {
      registro.reanudar();
      reevaluar();
    },
    informarEscucha(libroId: string, cuerpo: unknown) {
      registro.registrarEscucha(libroId, cuerpo, reloj().toISOString(), catalogo.primera(), id => { catalogo.buscar(id); });
      reevaluar();
      return plan(libroId);
    },
    cambiarAjustes(cuerpo: unknown) {
      const ajustes = registro.guardarAjustes(cuerpo);
      reevaluar();
      return ajustes;
    },
    plan,
    cerrar() {
      cerrada = true;
      activo?.abort();
      return pendiente;
    },
  };
}
