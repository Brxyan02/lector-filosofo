import type { FastifyInstance } from "fastify";
import type { VerificadorDeCredencial } from "./contexto.ts";

const CABECERA = /^Bearer (\S+)$/;

export function instalarAutenticacion(
  servidor: FastifyInstance,
  verificadores: readonly VerificadorDeCredencial[],
  rutasPublicas: readonly string[],
): void {
  const publicas = new Set(rutasPublicas);
  servidor.addHook("onRequest", async (peticion, respuesta) => {
    const ruta = peticion.url.split("?")[0] ?? "";
    if (publicas.has(`${peticion.method} ${ruta}`)) return;
    const credencial = CABECERA.exec(peticion.headers.authorization ?? "")?.[1];
    if (credencial === undefined) {
      return respuesta.code(401).send({ codigo: "no-autorizado", mensaje: "Credencial requerida" });
    }
    if (!verificadores.some((verificar) => verificar(credencial))) {
      return respuesta.code(401).send({ codigo: "no-autorizado", mensaje: "Credencial inválida" });
    }
  });
}
