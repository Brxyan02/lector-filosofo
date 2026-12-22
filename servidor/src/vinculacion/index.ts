import { respuestaVinculacion, solicitudVinculacion } from "@lector/contratos";
import { z } from "zod";
import type { Contexto } from "../nucleo/index.ts";
import type { Reloj } from "./aplicacion/puertos.ts";
import { verificarCredencial, vincularDispositivo } from "./aplicacion/vinculacion.ts";
import { crearDependenciasVinculacion } from "./infraestructura/dependencias.ts";

export { generarCodigo, listarDispositivos, revocarDispositivo } from "./aplicacion/vinculacion.ts";

const credencialVinculacion = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export function crearContextoVinculacion(reloj: Reloj = Date.now): Contexto {
  return {
    nombre: "vinculacion",
    rutasPublicas: ["POST /vinculacion"],
    crearVerificador({ base }) {
      const dependencias = crearDependenciasVinculacion(base, reloj);
      return (credencial) => {
        const entrada = credencialVinculacion.safeParse(credencial);
        return entrada.success && verificarCredencial(dependencias, entrada.data);
      };
    },
    registrar(servidor, { base }) {
      const dependencias = crearDependenciasVinculacion(base, reloj);
      servidor.post("/vinculacion", { bodyLimit: 1024 }, (peticion, respuesta) => {
        const solicitud = solicitudVinculacion.parse(peticion.body);
        const resultado = respuestaVinculacion.parse(vincularDispositivo(dependencias, solicitud));
        return respuesta.header("Cache-Control", "no-store").code(201).send(resultado);
      });
    },
  };
}

export const contextoVinculacion: Contexto = crearContextoVinculacion();
