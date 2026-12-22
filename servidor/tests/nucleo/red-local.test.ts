import { describe, expect, it } from "vitest";
import { esDireccionLocal } from "../../src/nucleo/red-local.ts";
import { crearServidor } from "../../src/servidor.ts";

describe("direcciones locales", () => {
  it.each(["127.0.0.1", "10.1.2.3", "192.168.18.20", "172.16.0.1", "172.31.255.1", "169.254.1.1", "::1", "fe80::1", "fd12:3456::1", "::ffff:192.168.1.5"])(
    "acepta %s",
    (direccion) => {
      expect(esDireccionLocal(direccion)).toBe(true);
    },
  );

  it.each(["8.8.8.8", "172.32.0.1", "172.15.0.1", "200.1.2.3", "2001:db8::1", "::ffff:8.8.8.8", "", "no-es-ip"])(
    "rechaza %s",
    (direccion) => {
      expect(esDireccionLocal(direccion)).toBe(false);
    },
  );
});

describe("servidor y red local", () => {
  it("atiende desde una dirección local", async () => {
    const respuesta = await crearServidor().inject({ method: "GET", url: "/salud", remoteAddress: "192.168.1.9" });
    expect(respuesta.statusCode).toBe(200);
  });

  it("rechaza con 403 desde una dirección pública", async () => {
    const respuesta = await crearServidor().inject({ method: "GET", url: "/salud", remoteAddress: "8.8.8.8" });
    expect(respuesta.statusCode).toBe(403);
    expect(respuesta.json()).toEqual({ codigo: "red-no-permitida", mensaje: "Acceso solo desde la red local" });
  });
});
