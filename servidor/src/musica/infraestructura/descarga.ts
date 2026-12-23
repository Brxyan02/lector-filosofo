import { createReadStream } from "node:fs";
import type { FastifyReply } from "fastify";

const FORMATO_RANGO = /^bytes=(\d{0,16})-(\d{0,16})$/i;

function calcularRango(range: string, bytes: number): { inicio: number; fin: number } | undefined {
  const [, desde = "", hasta = ""] = FORMATO_RANGO.exec(range) ?? [];
  if (desde === "" && hasta === "") return undefined;
  if (desde === "") {
    const ultimos = Number(hasta);
    return ultimos === 0 ? undefined : { inicio: Math.max(0, bytes - ultimos), fin: bytes - 1 };
  }
  const inicio = Number(desde);
  const fin = hasta === "" ? bytes - 1 : Math.min(Number(hasta), bytes - 1);
  return inicio > fin ? undefined : { inicio, fin };
}

export function descargar(respuesta: FastifyReply, archivo: string, bytes: number, range?: string) {
  respuesta.header("Accept-Ranges", "bytes");
  let inicio = 0;
  let fin = bytes - 1;
  if (range !== undefined) {
    const rango = calcularRango(range, bytes);
    if (rango === undefined) {
      return respuesta.code(416).header("Content-Range", `bytes */${String(bytes)}`).send();
    }
    ({ inicio, fin } = rango);
    respuesta.code(206).header("Content-Range", `bytes ${String(inicio)}-${String(fin)}/${String(bytes)}`);
  }
  return respuesta
    .type("audio/mp4")
    .header("Content-Length", fin - inicio + 1)
    .send(createReadStream(archivo, { start: inicio, end: fin }));
}
