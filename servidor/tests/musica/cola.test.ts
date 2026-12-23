import { describe, expect, it } from "vitest";
import { crearCola } from "../../src/musica/aplicacion/cola.ts";
import { FalloMusica } from "../../src/musica/dominio/cancion.ts";

function compuerta() {
  let abrir: () => void = () => undefined;
  const abierta = new Promise<void>((resolver) => {
    abrir = resolver;
  });
  return { abierta, abrir };
}

describe("cola de preparación", () => {
  it("ejecuta de uno en uno y rechaza cuando la espera está llena", async () => {
    const cola = crearCola(1, 1);
    const puerta = compuerta();
    const orden: string[] = [];
    const primero = cola.ejecutar(async () => {
      orden.push("a");
      await puerta.abierta;
    });
    const segundo = cola.ejecutar(() => {
      orden.push("b");
      return Promise.resolve();
    });
    await expect(cola.ejecutar(() => Promise.resolve())).rejects.toBeInstanceOf(FalloMusica);
    expect(orden).toEqual(["a"]);
    puerta.abrir();
    await Promise.all([primero, segundo]);
    expect(orden).toEqual(["a", "b"]);
  });

  it("libera el turno aunque el trabajo falle", async () => {
    const cola = crearCola(1, 0);
    await expect(cola.ejecutar(() => Promise.reject(new Error("falla")))).rejects.toThrow("falla");
    await expect(cola.ejecutar(() => Promise.resolve(1))).resolves.toBe(1);
  });
});
