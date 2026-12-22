import { describe, expect, it } from "vitest";
import { estadoDescarga, estadoLibro, estadoTrabajoNarracion } from "../src/index.ts";

describe("estados compartidos", () => {
  it("acepta los estados del glosario para el libro", () => {
    for (const valor of ["procesando", "por-revisar", "listo", "con-error"]) {
      expect(estadoLibro.parse(valor)).toBe(valor);
    }
  });

  it("acepta los estados del glosario para el trabajo de narración", () => {
    for (const valor of ["en-cola", "en-curso", "terminado", "fallido", "cancelado"]) {
      expect(estadoTrabajoNarracion.parse(valor)).toBe(valor);
    }
  });

  it("acepta los estados del glosario para la descarga", () => {
    for (const valor of ["pendiente", "descargando", "guardada", "fallida"]) {
      expect(estadoDescarga.parse(valor)).toBe(valor);
    }
  });

  it("rechaza un estado desconocido", () => {
    expect(estadoLibro.safeParse("borrado").success).toBe(false);
  });
});
