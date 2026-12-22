import { describe, expect, it } from "vitest";
import { solicitudNarracion, solicitudVinculacion, trabajoNarracion } from "../src/index.ts";

describe("contratos de la API", () => {
  it("acepta una solicitud de vinculación válida", () => {
    expect(solicitudVinculacion.safeParse({ codigo: "123456", nombre: "Mi celular" }).success).toBe(true);
  });

  it("rechaza un código que no tiene 6 dígitos", () => {
    expect(solicitudVinculacion.safeParse({ codigo: "12345", nombre: "Mi celular" }).success).toBe(false);
    expect(solicitudVinculacion.safeParse({ codigo: "12345a", nombre: "Mi celular" }).success).toBe(false);
  });

  it("rechaza un nombre de más de 40 caracteres o con caracteres de control", () => {
    expect(solicitudVinculacion.safeParse({ codigo: "123456", nombre: "a".repeat(41) }).success).toBe(false);
    expect(solicitudVinculacion.safeParse({ codigo: "123456", nombre: "a\nb" }).success).toBe(false);
  });

  it("exige capítulo y voz para narrar", () => {
    expect(solicitudNarracion.safeParse({ capituloId: "c1" }).success).toBe(false);
  });

  it("acepta un trabajo sin audio todavía", () => {
    const trabajo = {
      id: "t1",
      capituloId: "c1",
      vozId: "v1",
      estado: "en-cola",
      parrafosHechos: 0,
      parrafosTotales: 10,
      motivoFallo: null,
      audio: null,
    };
    expect(trabajoNarracion.safeParse(trabajo).success).toBe(true);
  });
});
