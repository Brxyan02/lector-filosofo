import { isIPv4, isIPv6 } from "node:net";
import type { FastifyInstance } from "fastify";

function esIpv4Local(direccion: string): boolean {
  const partes = direccion.split(".").map(Number);
  const [a, b] = partes;
  if (a === undefined || b === undefined) return false;
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

export function esDireccionLocal(direccion: string): boolean {
  if (isIPv4(direccion)) return esIpv4Local(direccion);
  if (!isIPv6(direccion)) return false;
  const minuscula = direccion.toLowerCase();
  if (minuscula === "::1") return true;
  const mapeada = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(minuscula)?.[1];
  if (mapeada !== undefined) return esIpv4Local(mapeada);
  return /^f[cd][0-9a-f]{2}:/.test(minuscula) || /^fe[89ab][0-9a-f]:/.test(minuscula);
}

export function instalarSoloRedLocal(servidor: FastifyInstance): void {
  servidor.addHook("onRequest", async (peticion, respuesta) => {
    if (!esDireccionLocal(peticion.ip)) {
      return respuesta.code(403).send({ codigo: "red-no-permitida", mensaje: "Acceso solo desde la red local" });
    }
  });
}
