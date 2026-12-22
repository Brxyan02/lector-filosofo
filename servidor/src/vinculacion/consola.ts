import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { abrirBase, aplicarMigraciones, cargarConfiguracion, ErrorDeNegocio } from "../nucleo/index.ts";
import { generarCodigo, listarDispositivos, revocarDispositivo } from "./index.ts";
import { crearDependenciasVinculacion } from "./infraestructura/dependencias.ts";

const argumentos = z.union([
  z.tuple([z.literal("codigo")]),
  z.tuple([z.literal("dispositivos")]),
  z.tuple([z.literal("revocar"), z.uuid()]),
]);

function ejecutar(entrada: z.infer<typeof argumentos>): void {
  const configuracion = cargarConfiguracion(process.env);
  mkdirSync(configuracion.datos, { recursive: true, mode: 0o700 });
  const base = abrirBase(join(configuracion.datos, "base.sqlite"));
  try {
    const dependencias = crearDependenciasVinculacion(base);
    aplicarMigraciones(base, fileURLToPath(new URL("../../migraciones/", import.meta.url)));

    if (entrada[0] === "codigo") {
      process.stdout.write(`${generarCodigo(dependencias)}\n`);
    } else if (entrada[0] === "dispositivos") {
      process.stdout.write(`${JSON.stringify(listarDispositivos(dependencias), null, 2)}\n`);
    } else if (revocarDispositivo(dependencias, entrada[1])) {
      process.stdout.write("Dispositivo revocado\n");
    } else {
      throw new ErrorDeNegocio(404, "dispositivo-no-encontrado", "Dispositivo no encontrado");
    }
  } finally {
    base.close();
  }
}

const entrada = argumentos.safeParse(process.argv.slice(2));
try {
  if (!entrada.success) {
    throw new ErrorDeNegocio(400, "comando-invalido", "Uso: vinculacion codigo|dispositivos|revocar <id>");
  }
  ejecutar(entrada.data);
} catch (error) {
  process.stderr.write(`${error instanceof ErrorDeNegocio ? error.message : "No se pudo completar la operación"}\n`);
  process.exitCode = 1;
}
