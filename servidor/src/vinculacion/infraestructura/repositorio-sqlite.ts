import { z } from "zod";
import type { BaseDeDatos } from "../../nucleo/index.ts";
import type { RepositorioDeVinculacion } from "../aplicacion/puertos.ts";

const bytes = z.instanceof(Uint8Array);
const filaEstado = z.object({
  huella: bytes.nullable(),
  sal: bytes.nullable(),
  caduca: z.number().nullable(),
  fallos: z.number(),
  ultimo_fallo: z.number().nullable(),
});
const filaDispositivo = z.object({ id: z.string(), nombre: z.string(), vinculado: z.string() });

export function crearRepositorioVinculacion(base: BaseDeDatos): RepositorioDeVinculacion {
  return {
    enEscritura(trabajo) {
      base.exec("BEGIN IMMEDIATE");
      try {
        const resultado = trabajo();
        base.exec("COMMIT");
        return resultado;
      } catch (error) {
        base.exec("ROLLBACK");
        throw error;
      }
    },
    leerEstado() {
      const fila = filaEstado.parse(base.prepare(
        "SELECT huella, sal, caduca, fallos, ultimo_fallo FROM vinculacion WHERE id = 1",
      ).get());
      const { huella, sal, caduca } = fila;
      return {
        codigo: huella === null || sal === null || caduca === null ? null : { huella, sal, caduca },
        intentos: { fallos: fila.fallos, ultimoFallo: fila.ultimo_fallo },
      };
    },
    guardarEstado({ codigo, intentos }) {
      base.prepare("UPDATE vinculacion SET huella = ?, sal = ?, caduca = ?, fallos = ?, ultimo_fallo = ? WHERE id = 1")
        .run(codigo?.huella ?? null, codigo?.sal ?? null, codigo?.caduca ?? null, intentos.fallos, intentos.ultimoFallo);
    },
    listarDispositivos() {
      return filaDispositivo.array().parse(
        base.prepare("SELECT id, nombre, vinculado FROM dispositivos_vinculados ORDER BY vinculado, id").all(),
      );
    },
    guardarDispositivo({ id, nombre, vinculado }, huella) {
      base.prepare("INSERT INTO dispositivos_vinculados (id, nombre, huella, vinculado) VALUES (?, ?, ?, ?)")
        .run(id, nombre, huella, vinculado);
    },
    listarHuellas() {
      return base.prepare("SELECT huella FROM dispositivos_vinculados").all().map((fila) => bytes.parse(fila.huella));
    },
    revocarDispositivo(id) {
      const { changes } = base.prepare("DELETE FROM dispositivos_vinculados WHERE id = ?").run(id);
      return Number(changes) > 0;
    },
  };
}
