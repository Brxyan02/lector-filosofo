import type { FastifyInstance } from "fastify";
import { ZodError } from "zod";

export class ErrorDeNegocio extends Error {
  readonly estado: number;
  readonly codigo: string;

  constructor(estado: number, codigo: string, mensaje: string) {
    super(mensaje);
    this.estado = estado;
    this.codigo = codigo;
  }
}

function estadoHttp(error: unknown): number {
  if (typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number") {
    return error.statusCode;
  }
  return 500;
}

export function instalarManejoDeErrores(servidor: FastifyInstance): void {
  servidor.setNotFoundHandler(async (_peticion, respuesta) =>
    respuesta.code(404).send({ codigo: "no-encontrado", mensaje: "No encontrado" }),
  );
  servidor.setErrorHandler(async (error, _peticion, respuesta) => {
    if (error instanceof ErrorDeNegocio) {
      return respuesta.code(error.estado).send({ codigo: error.codigo, mensaje: error.message });
    }
    if (error instanceof ZodError) {
      return respuesta.code(400).send({ codigo: "peticion-invalida", mensaje: "La petición no es válida" });
    }
    const estado = estadoHttp(error);
    if (estado >= 400 && estado < 500) {
      return respuesta.code(estado).send({ codigo: "peticion-invalida", mensaje: "La petición no es válida" });
    }
    return respuesta.code(500).send({ codigo: "error-interno", mensaje: "Error interno" });
  });
}
