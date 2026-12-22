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

  it("responde 401 en una ruta inexistente sin credencial", async () => {
    const servidor = crearServidor();
    const respuesta = await servidor.inject({ method: "GET", url: "/nada" });
    expect(respuesta.statusCode).toBe(401);
    await servidor.close();
  });
});
