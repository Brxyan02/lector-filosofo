import { describe, expect, it } from "vitest";
import { crearServidor } from "../src/servidor.ts";

describe("salud del servidor", () => {
  it("responde que está activo", async () => {
    const servidor = crearServidor();
    const respuesta = await servidor.inject({ method: "GET", url: "/salud" });
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual({ estado: "activo" });
    await servidor.close();
  });

  it("responde 404 sin detalles en una ruta inexistente", async () => {
    const servidor = crearServidor();
    const respuesta = await servidor.inject({ method: "GET", url: "/nada" });
    expect(respuesta.statusCode).toBe(404);
    await servidor.close();
  });
});
