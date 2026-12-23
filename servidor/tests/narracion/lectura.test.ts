import { AJUSTES_LECTURA_POR_DEFECTO } from "@lector/contratos";
import { describe, expect, it } from "vitest";
import {
  dividirEnBloques, duracionEstimada, elegirVentana, tiposLegibles, type UbicacionBloque,
} from "../../src/narracion/dominio/lectura.ts";

const parrafos = (...tamanos: number[]) => tamanos.map((caracteres, orden) => ({ orden, caracteres }));

describe("dividirEnBloques", () => {
  it("acepta un límite de caracteres distinto del predeterminado", () => {
    const bloques = dividirEnBloques(parrafos(400, 600, 39, 165, 15), 1000);
    expect(bloques.map(({ parrafoInicio, parrafoFin }) => [parrafoInicio, parrafoFin])).toEqual([[0, 1], [2, 4]]);
    expect(dividirEnBloques(parrafos(400, 600, 39, 165, 15), 1500)).toHaveLength(1);
  });

  it("agrupa párrafos consecutivos sin superar el límite", () => {
    expect(dividirEnBloques(parrafos(4000, 4000, 4000, 100))).toEqual([
      { orden: 0, parrafoInicio: 0, parrafoFin: 1, caracteres: 8000 },
      { orden: 1, parrafoInicio: 2, parrafoFin: 3, caracteres: 4100 },
    ]);
  });

  it("no parte un párrafo mayor al límite y lo deja solo", () => {
    expect(dividirEnBloques(parrafos(100, 20000, 100))).toEqual([
      { orden: 0, parrafoInicio: 0, parrafoFin: 0, caracteres: 100 },
      { orden: 1, parrafoInicio: 1, parrafoFin: 1, caracteres: 20000 },
      { orden: 2, parrafoInicio: 2, parrafoFin: 2, caracteres: 100 },
    ]);
  });

  it("acepta un bloque exacto de 9000 caracteres y no produce bloques vacíos", () => {
    expect(dividirEnBloques(parrafos(4500, 4500))).toHaveLength(1);
    expect(dividirEnBloques([])).toEqual([]);
  });
});

describe("lectura", () => {
  it("estima la duración a 15 caracteres por segundo", () => {
    expect(duracionEstimada(9000)).toBe(600);
  });

  it("solo lee el contenido con los ajustes por defecto", () => {
    expect(tiposLegibles(AJUSTES_LECTURA_POR_DEFECTO)).toEqual(["contenido"]);
    expect(tiposLegibles({ ...AJUSTES_LECTURA_POR_DEFECTO, leerPrologo: true, leerNotas: true }))
      .toEqual(["contenido", "prologo", "nota"]);
  });
});

describe("elegirVentana", () => {
  const bloque = (capituloId: string, capituloOrden: number, orden: number, inicio: number, fin: number): UbicacionBloque =>
    ({ id: `${capituloId}-${String(orden)}`, capituloId, capituloOrden, parrafoInicio: inicio, parrafoFin: fin });
  const bloques = [bloque("a", 1, 0, 0, 4), bloque("a", 1, 1, 5, 9), bloque("b", 3, 0, 0, 2), bloque("b", 3, 1, 3, 8)];

  it("toma el bloque del punto y los siguientes del adelanto", () => {
    expect(elegirVentana(bloques, { capituloId: "a", capituloOrden: 1, parrafo: 6 }, 2)).toEqual(["a-1", "b-0", "b-1"]);
    expect(elegirVentana(bloques, { capituloId: "a", capituloOrden: 1, parrafo: 0 }, 0)).toEqual(["a-0"]);
  });

  it("recorta la ventana al final del libro", () => {
    expect(elegirVentana(bloques, { capituloId: "b", capituloOrden: 3, parrafo: 4 }, 5)).toEqual(["b-1"]);
  });

  it("salta a la siguiente parte legible si el punto está en una parte no legible", () => {
    expect(elegirVentana(bloques, { capituloId: "x", capituloOrden: 2, parrafo: 0 }, 0)).toEqual(["b-0"]);
    expect(elegirVentana(bloques, { capituloId: "x", capituloOrden: 9, parrafo: 0 }, 1)).toEqual([]);
  });

  it("usa el último bloque de la parte si el párrafo queda fuera de rango", () => {
    expect(elegirVentana(bloques, { capituloId: "a", capituloOrden: 1, parrafo: 99 }, 0)).toEqual(["a-1"]);
  });
});
