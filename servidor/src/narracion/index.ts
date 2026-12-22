import { z } from "zod";
import { ErrorDeNegocio, type Contexto } from "../nucleo/index.ts";
import { crearCola } from "./aplicacion/cola.ts";
import type { MotorVoz } from "./dominio/narracion.ts";
import { archivos } from "./infraestructura/audio.ts";
import { descargar } from "./infraestructura/descarga.ts";
import { motorPython } from "./infraestructura/motor.ts";
import { trabajos } from "./infraestructura/trabajos.ts";

export type { MotorVoz };
const parametros = z.object({ id: z.uuid() });

export function crearNarracion(motor?: MotorVoz): Contexto {
  return {
    nombre: "narracion",
    registrar(servidor, { base, configuracion: { datos } }) {
      const registro = trabajos(base);
      const audio = archivos(datos);
      const cola = crearCola(registro, audio, motor ?? motorPython(datos));
      servidor.addHook("onReady", () => { cola.arrancar(); });
      servidor.addHook("preClose", () => cola.cerrar());
      servidor.get("/voces", () => registro.voces());
      servidor.post("/narraciones", (peticion, respuesta) =>
        respuesta.code(202).send(cola.solicitar(peticion.body)));
      servidor.get("/narraciones/:id", p => registro.consultar(parametros.parse(p.params).id).trabajo);
      servidor.delete("/narraciones/:id", p => cola.cancelar(parametros.parse(p.params).id));
      servidor.get("/narraciones/:id/audio", (p, respuesta) => {
        const { id } = parametros.parse(p.params);
        const { trabajo, libroId } = registro.consultar(id);
        if (!trabajo.audio) throw new ErrorDeNegocio(409, "sin-audio", "Audio no disponible");
        return descargar(respuesta, audio.descarga(libroId, id), trabajo.audio.bytes, p.headers.range);
      });
    },
  };
}

export const contextoNarracion: Contexto = crearNarracion();
