import { listaVoces, voz } from "@lector/contratos";
import { z } from "zod";
import { ErrorDeNegocio, type BaseDeDatos } from "../../nucleo/index.ts";

export const identificador = z.string().regex(/^[a-zA-Z0-9_-]{1,160}$/);
const configurada = voz.extend({
  id: identificador,
  temperatura: z.number().positive(),
  top_p: z.number().positive().max(1),
  top_k: z.number().int().positive(),
});

export function voces(base: BaseDeDatos) {
  return {
    listar: () => listaVoces.parse(base.prepare("SELECT id,nombre,idioma FROM voces ORDER BY nombre").all()),
    buscar(id: string) {
      const fila = base.prepare("SELECT * FROM voces WHERE id=?").get(id);
      if (!fila) throw new ErrorDeNegocio(404, "sin-voz", "Voz no encontrada");
      return configurada.parse(fila);
    },
    primera() {
      const fila = base.prepare("SELECT id FROM voces ORDER BY nombre LIMIT 1").get();
      if (!fila) throw new ErrorDeNegocio(404, "sin-voz", "No hay voces disponibles");
      return identificador.parse(fila.id);
    },
  };
}
