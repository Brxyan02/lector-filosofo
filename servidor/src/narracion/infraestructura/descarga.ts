import { createReadStream } from "node:fs";
import type { FastifyReply } from "fastify";
import { z } from "zod";

const rango = z.string().regex(/^bytes=\d{0,16}-\d{0,16}$/i);

export function descargar(respuesta: FastifyReply, archivo: string, bytes: number, range?: string) {
  respuesta.header("Accept-Ranges", "bytes");
  let start = 0;
  let end = bytes - 1;
  if (range !== undefined) {
    const entrada = rango.safeParse(range);
    const [desde, hasta] = entrada.data?.slice(6).split("-") ?? [];
    start = desde ? Number(desde) : Math.max(0, bytes - Number(hasta));
    if (desde && hasta) end = Math.min(end, Number(hasta));
    if (!Number.isSafeInteger(start) || start > end) {
      return respuesta.code(416).header("Content-Range", `bytes */${String(bytes)}`).send();
    }
    respuesta.code(206).header("Content-Range", `bytes ${String(start)}-${String(end)}/${String(bytes)}`);
  }
  return respuesta.type("audio/mp4").header("Content-Length", end - start + 1)
    .send(createReadStream(archivo, { start, end }));
}
