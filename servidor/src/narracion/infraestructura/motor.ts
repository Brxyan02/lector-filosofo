import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { FalloNarracion, type MotorVoz } from "../dominio/narracion.ts";

const programa = fileURLToPath(new URL("../../../motor-voz/motor.py", import.meta.url));
const respuesta = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), segundos: z.number().positive() }),
  z.object({ ok: z.literal(false), motivo: z.string().max(120) }),
]);

export function motorPython(datos: string): MotorVoz {
  return (voz, señal) => {
    const carpeta = join(datos, "voces", voz.id);
    if (!["referencia.wav", "referencia.txt"].every(n => existsSync(join(carpeta, n)))) {
      throw new FalloNarracion("Falta el audio o el texto de referencia de la voz");
    }
    const python = z.string().min(1).default("python3").parse(process.env.MOTOR_PYTHON);
    const proceso = spawn(python, [
      programa, carpeta, String(voz.temperatura), String(voz.top_p), String(voz.top_k),
    ], { stdio: ["pipe", "pipe", "ignore"] });
    const salida = createInterface({ input: proceso.stdout });
    const lineas = salida[Symbol.asyncIterator]();
    const detener = () => { proceso.kill("SIGKILL"); };
    señal.addEventListener("abort", detener, { once: true });
    proceso.stdin.on("error", detener);
    proceso.on("error", () => { salida.close(); });
    const fin = new Promise<void>(resolve => proceso.once("close", () => { resolve(); }));
    return {
      async generar(texto, archivo) {
        const caida = new FalloNarracion("Motor de voz no disponible");
        if (!proceso.stdin.writable) throw caida;
        proceso.stdin.write(`${JSON.stringify({ texto, salida: archivo })}\n`);
        const limite = setTimeout(detener, 1800000);
        try {
          const linea = await lineas.next();
          if (linea.done) throw caida;
          const resultado = respuesta.parse(JSON.parse(linea.value));
          if (!resultado.ok) throw new FalloNarracion("El motor no pudo narrar el párrafo");
          return resultado.segundos;
        } finally {
          clearTimeout(limite);
        }
      },
      cerrar() {
        señal.removeEventListener("abort", detener);
        detener();
        return fin;
      },
    };
  };
}
