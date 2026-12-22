import { z } from "zod";
import { ErrorDeNegocio, type Contexto } from "../nucleo/index.ts";
import { crearPlanificador } from "./aplicacion/planificador.ts";
import { FalloNarracion, type MotorVoz } from "./dominio/narracion.ts";
import { archivos } from "./infraestructura/audio.ts";
import { bloques } from "./infraestructura/bloques.ts";
import { descargar } from "./infraestructura/descarga.ts";
import { motorPython } from "./infraestructura/motor.ts";
import { identificador, voces } from "./infraestructura/voces.ts";

export { FalloNarracion, type MotorVoz };
const parametros = z.object({ id: identificador });

export function crearNarracion(motor?: MotorVoz, reloj: () => Date = () => new Date()): Contexto {
  return {
    nombre: "narracion",
    registrar(servidor, { base, configuracion: { datos } }) {
      const registro = bloques(base);
      const catalogo = voces(base);
      const audio = archivos(datos);
      const planificador = crearPlanificador(registro, catalogo, audio, motor ?? motorPython(datos), reloj);
      servidor.addHook("onReady", () => { planificador.arrancar(); });
      servidor.addHook("preClose", () => planificador.cerrar());
      servidor.get("/voces", () => catalogo.listar());
      servidor.get("/ajustes", () => registro.ajustes());
      servidor.put("/ajustes", peticion => planificador.cambiarAjustes(peticion.body));
      servidor.get("/libros/:id/lectura", peticion => planificador.plan(parametros.parse(peticion.params).id));
      servidor.post("/libros/:id/escucha", (peticion, respuesta) =>
        respuesta.code(202).send(planificador.informarEscucha(parametros.parse(peticion.params).id, peticion.body)));
      servidor.get("/bloques/:id/audio", (peticion, respuesta) => {
        const { id } = parametros.parse(peticion.params);
        const { estado, libroId } = registro.bloque(id);
        const bytes = estado === "listo" ? audio.tamano(libroId, id) : null;
        if (bytes === null) throw new ErrorDeNegocio(409, "sin-audio", "Audio no disponible");
        return descargar(respuesta, audio.ruta(libroId, id), bytes, peticion.headers.range);
      });
    },
  };
}

export const contextoNarracion: Contexto = crearNarracion();
