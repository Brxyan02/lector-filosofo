import type { FastifyInstance } from "fastify";
import type { BaseDeDatos } from "./base-de-datos.ts";
import type { Configuracion } from "./configuracion.ts";

export interface Dependencias {
  readonly base: BaseDeDatos;
  readonly configuracion: Configuracion;
}

export type VerificadorDeCredencial = (credencial: string) => boolean;

export interface Contexto {
  readonly nombre: string;
  readonly rutasPublicas?: readonly string[];
  crearVerificador?(dependencias: Dependencias): VerificadorDeCredencial;
  registrar(servidor: FastifyInstance, dependencias: Dependencias): void;
}
