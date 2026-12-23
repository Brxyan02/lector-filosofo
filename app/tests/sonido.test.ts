import { describe, expect, it } from "vitest";
import { crearRepositorioSonidoMemoria } from "../src/datos/sonido-memoria";
import {
  ajustarVolumen, fraccionDesdePosicion, porcentajeDeVolumen, redondearVolumen, sonidoPorDefecto, valorDesdeFraccion,
} from "../src/dominio/sonido";

describe("ajustes de sonido", () => {
  it("usa 60 % de lectura y 20 % de fondo por defecto", async () => {
    const repositorio = crearRepositorioSonidoMemoria();
    expect(await repositorio.obtenerSonido()).toEqual({ volumenLectura: 0.6, volumenFondo: 0.2 });
    expect(sonidoPorDefecto).toEqual({ volumenLectura: 0.6, volumenFondo: 0.2 });
  });

  it("guarda los volúmenes y rechaza valores fuera de rango", async () => {
    const repositorio = crearRepositorioSonidoMemoria();
    await repositorio.guardarSonido({ volumenLectura: 0.8, volumenFondo: 0.05 });
    expect(await repositorio.obtenerSonido()).toEqual({ volumenLectura: 0.8, volumenFondo: 0.05 });
    await expect(repositorio.guardarSonido({ volumenLectura: 1.2, volumenFondo: 0.1 })).rejects.toThrow();
    await expect(repositorio.guardarSonido({ volumenLectura: 0.5, volumenFondo: Number.NaN })).rejects.toThrow();
    expect(await repositorio.obtenerSonido()).toEqual({ volumenLectura: 0.8, volumenFondo: 0.05 });
  });

  it("redondea y limita el volumen a pasos de 1 %", () => {
    expect(redondearVolumen(0.456)).toBe(0.46);
    expect(redondearVolumen(-3)).toBe(0);
    expect(redondearVolumen(7)).toBe(1);
    expect(redondearVolumen(Number.NaN)).toBe(0);
    expect(porcentajeDeVolumen(0.6)).toBe(60);
    expect(porcentajeDeVolumen(0.205)).toBe(21);
  });

  it("calcula la fracción del deslizador desde la posición táctil", () => {
    expect(fraccionDesdePosicion(50, 200)).toBe(0.25);
    expect(fraccionDesdePosicion(-10, 200)).toBe(0);
    expect(fraccionDesdePosicion(500, 200)).toBe(1);
    expect(fraccionDesdePosicion(10, 0)).toBe(0);
    expect(valorDesdeFraccion(0.333)).toBe(0.33);
  });

  it("mueve el valor con acciones de accesibilidad en pasos de 5 %", () => {
    expect(ajustarVolumen(0.6, 1)).toBe(0.65);
    expect(ajustarVolumen(0.6, -1)).toBe(0.55);
    expect(ajustarVolumen(0.98, 1)).toBe(1);
    expect(ajustarVolumen(0.02, -1)).toBe(0);
  });
});
