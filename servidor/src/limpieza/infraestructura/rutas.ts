import { actualizacionCapitulo, capitulo } from "@lector/contratos";
import { ErrorDeNegocio, type Contexto } from "../../nucleo/index.ts";
import { actualizarInclusion, listarCapitulos } from "./capitulos-sqlite.ts";

const parametrosCapitulo = capitulo.pick({ id: true });

export const contextoLimpieza: Contexto = {
  nombre: "limpieza",
  registrar(servidor, { base }) {
    servidor.get("/libros/:id/capitulos", (peticion) => {
      const { id } = parametrosCapitulo.parse(peticion.params);
      return listarCapitulos(base, id);
    });
    servidor.patch("/capitulos/:id", (peticion, respuesta) => {
      const { id } = parametrosCapitulo.parse(peticion.params);
      const { incluido } = actualizacionCapitulo.parse(peticion.body);
      if (!actualizarInclusion(base, id, incluido)) {
        throw new ErrorDeNegocio(404, "no-encontrado", "Capítulo no encontrado");
      }
      return respuesta.code(204).send();
    });
  },
};
