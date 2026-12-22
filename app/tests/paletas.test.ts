import { describe, expect, it } from "vitest";
import { colores, medidas } from "../src/ui/paletas";

function luminancia(color: string): number {
  return [0.2126, 0.7152, 0.0722].reduce((suma, peso, indice) => {
    const canal = Number.parseInt(color.slice(1 + 2 * indice, 3 + 2 * indice), 16) / 255;
    return suma + peso * (canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4);
  }, 0);
}

function contraste(color: string, fondo: string): number {
  const a = luminancia(color);
  const b = luminancia(fondo);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe("tokens de interfaz", () => {
  it.each(Object.entries(colores))("mantiene contraste AA en el tema %s", (_, paleta) => {
    for (const fondo of [paleta.fondo, paleta.superficie, paleta.seleccionado]) {
      for (const texto of [paleta.texto, paleta.secundario, paleta.error]) {
        expect(contraste(texto, fondo)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contraste(paleta.borde, fondo)).toBeGreaterThanOrEqual(3);
      expect(contraste(paleta.primario, fondo)).toBeGreaterThanOrEqual(3);
    }
    expect(contraste(paleta.sobrePrimario, paleta.primario)).toBeGreaterThanOrEqual(4.5);
  });

  it("define un mínimo de 48 dp para controles táctiles", () => {
    expect(medidas.zonaTactil).toBeGreaterThanOrEqual(48);
  });
});
