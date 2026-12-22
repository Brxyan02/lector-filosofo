import { describe, expect, it, vi } from "vitest";
import { crearRepositorioMemoria, crearAlmacenSeguroMemoria } from "../src/datos/memoria";
import { crearConexion, normalizarDireccion } from "../src/dominio/conexion";
import { resolverTema } from "../src/dominio/tema";

const direccion = "http://servidor.example:8080";
const respuesta = { dispositivoId: "d1", credencial: ["valor", "ficticio"].join("-") };
const solicitud = { codigo: "000000", nombre: "Equipo de prueba" };

describe("vinculación", () => {
  it("acepta un origen HTTP(S) y rechaza credenciales, rutas y fragmentos", () => {
    expect(normalizarDireccion(` ${direccion}/ `)).toBe(direccion);
    expect(normalizarDireccion("https://servidor.example:8443")).toBe("https://servidor.example:8443");
    expect(normalizarDireccion("HTTP://servidor.example:8080")).toBe(direccion);
    for (const valor of ["servidor.example", "ftp://servidor.example", "http://a@servidor.example", `${direccion}/ruta`, `${direccion}?`, `${direccion}#`, "http:///servidor.example", `${direccion}/.`, "http://servidor.example:99999", "http://servidor.example:0"]) {
      expect(() => normalizarDireccion(valor)).toThrow("dirección");
    }
  });

  it("valida el código y el nombre, y persiste la vinculación solo en el almacén seguro", async () => {
    const preferencias = crearRepositorioMemoria();
    const seguro = crearAlmacenSeguroMemoria();
    const solicitar = vi.fn().mockResolvedValue(respuesta);
    let conexion = crearConexion(preferencias, seguro, solicitar);
    await expect(conexion.vincular(direccion, { ...solicitud, codigo: "123" })).rejects.toThrow("6 dígitos");
    expect(solicitar).not.toHaveBeenCalled();
    await expect(conexion.vincular(direccion, solicitud)).resolves.toMatchObject({ vinculado: true });
    expect(await preferencias.obtenerPreferencias()).toEqual({ direccion, tema: "sistema", vozId: null });
    conexion = crearConexion(preferencias, seguro, solicitar);
    await expect(conexion.leer()).resolves.toMatchObject({ vinculado: true, direccion });
    await expect(conexion.desvincular()).resolves.toEqual({ vinculado: false, direccion });
    expect(await seguro.leer()).toBeNull();
  });

  it("no recupera una vinculación de otro servidor ni invalida la sesión nueva por un 401 anterior", async () => {
    const preferencias = crearRepositorioMemoria();
    const seguro = crearAlmacenSeguroMemoria();
    const conexion = crearConexion(preferencias, seguro, vi.fn().mockResolvedValue(respuesta));
    const anterior = await conexion.vincular(direccion, solicitud);
    const nuevo = "https://otro.example";
    await preferencias.guardarDireccion(nuevo);
    await expect(conexion.leer()).resolves.toEqual({ direccion: nuevo, vinculado: false });
    await conexion.vincular(nuevo, solicitud);
    await expect(conexion.invalidar(anterior.vinculacion)).resolves.toMatchObject({ direccion: nuevo, vinculado: true });
    const actual = await conexion.leer();
    if (!actual.vinculado) throw new Error("Falta vinculación");
    await expect(conexion.invalidar(actual.vinculacion)).resolves.toEqual({ direccion: nuevo, vinculado: false });
  });

  it("resuelve el tema siguiendo el sistema solo cuando corresponde", () => {
    expect(resolverTema("sistema", "dark")).toBe("oscuro");
    expect(resolverTema("sistema", null)).toBe("claro");
    expect(resolverTema("claro", "dark")).toBe("claro");
    expect(resolverTema("oscuro", "light")).toBe("oscuro");
  });
});
