import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Contexto } from "../../src/nucleo/contexto.ts";
import { ErrorDeNegocio } from "../../src/nucleo/errores.ts";
import { crearServidor } from "../../src/servidor.ts";

const contextoDePrueba: Contexto = {
  nombre: "prueba",
  rutasPublicas: ["POST /abierta"],
  crearVerificador: () => (credencial) => credencial === "valida",
  registrar(servidor) {
    servidor.post("/abierta", () => ({ ok: true }));
    servidor.get("/privada", () => ({ ok: true }));
    servidor.post("/validada", (peticion) => {
      z.object({ numero: z.number() }).parse(peticion.body);
      return { ok: true };
    });
    servidor.get("/negocio", () => {
      throw new ErrorDeNegocio(409, "conflicto", "Ya existe");
    });
    servidor.get("/roto", () => {
      throw new Error("detalle interno en /home/usuario/secreto");
    });
  },
};

function servidor() {
  return crearServidor({ contextos: [contextoDePrueba] });
}

describe("servidor con núcleo", () => {
  it("deja pasar la ruta de salud sin credencial", async () => {
    const respuesta = await servidor().inject({ method: "GET", url: "/salud" });
    expect(respuesta.statusCode).toBe(200);
  });

  it("deja pasar una ruta pública declarada por un contexto", async () => {
    const respuesta = await servidor().inject({ method: "POST", url: "/abierta", payload: {} });
    expect(respuesta.statusCode).toBe(200);
  });

  it("responde 401 sin credencial", async () => {
    const respuesta = await servidor().inject({ method: "GET", url: "/privada" });
    expect(respuesta.statusCode).toBe(401);
    expect(respuesta.json()).toEqual({ codigo: "no-autorizado", mensaje: "Credencial requerida" });
  });

  it("responde 401 con una credencial falsa", async () => {
    const respuesta = await servidor().inject({
      method: "GET",
      url: "/privada",
      headers: { authorization: "Bearer falsa" },
    });
    expect(respuesta.statusCode).toBe(401);
  });

  it("atiende con una credencial válida", async () => {
    const respuesta = await servidor().inject({
      method: "GET",
      url: "/privada",
      headers: { authorization: "Bearer valida" },
    });
    expect(respuesta.statusCode).toBe(200);
  });

  it("responde 400 cuando el cuerpo incumple el esquema", async () => {
    const respuesta = await servidor().inject({
      method: "POST",
      url: "/validada",
      headers: { authorization: "Bearer valida" },
      payload: { numero: "no" },
    });
    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.json()).toMatchObject({ codigo: "peticion-invalida" });
  });

  it("devuelve el estado y el código de un error de negocio", async () => {
    const respuesta = await servidor().inject({
      method: "GET",
      url: "/negocio",
      headers: { authorization: "Bearer valida" },
    });
    expect(respuesta.statusCode).toBe(409);
    expect(respuesta.json()).toEqual({ codigo: "conflicto", mensaje: "Ya existe" });
  });

  it("oculta los detalles de un error interno", async () => {
    const respuesta = await servidor().inject({
      method: "GET",
      url: "/roto",
      headers: { authorization: "Bearer valida" },
    });
    expect(respuesta.statusCode).toBe(500);
    expect(respuesta.body).not.toContain("/home/usuario");
    expect(respuesta.json()).toEqual({ codigo: "error-interno", mensaje: "Error interno" });
  });

  it("responde 404 con el mismo formato de error", async () => {
    const respuesta = await servidor().inject({
      method: "GET",
      url: "/nada",
      headers: { authorization: "Bearer valida" },
    });
    expect(respuesta.statusCode).toBe(404);
    expect(respuesta.json()).toMatchObject({ codigo: "no-encontrado" });
  });
});
