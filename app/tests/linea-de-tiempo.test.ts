import type { PlanLectura } from "@lector/contratos";
import { describe, expect, it } from "vitest";
import {
  construirLineaDeTiempo, describirTiempo, formatearTiempo, hayBloquesPendientes, posicionDeToque, tramosContinuos, duracionEstimada, inicioDeParrafo, posicionGlobal, segmentosDeBarra, ubicar, ubicarAvance, ubicarEnBloque,
} from "../src/dominio/linea-de-tiempo";
import { bloque, planDeEjemplo } from "./plan-ejemplo";

describe("línea de tiempo", () => {
  it("acumula tramos con duración real si el bloque está listo y estimada si no, y marca los cortes entre partes", () => {
    const linea = construirLineaDeTiempo(planDeEjemplo());
    expect(linea.tramos.map(({ bloqueId, inicio, fin, real }) => [bloqueId, inicio, fin, real]))
      .toEqual([["b1", 0, 60, true], ["b2", 60, 100, true], ["b3", 100, 200, false], ["b4", 200, 250, false]]);
    expect(linea.cortes).toEqual([100, 200]);
    expect(linea.duracionTotal).toBe(250);
    expect(linea.partes.map(({ capituloId, inicio, fin }) => [capituloId, inicio, fin])).toEqual([["c1", 0, 100], ["c2", 100, 200], ["c3", 200, 250]]);
  });

  it("ordena secciones y bloques por su orden y omite partes sin bloques", () => {
    const plan = planDeEjemplo();
    const desordenado: PlanLectura = { ...plan, secciones: [
      ...plan.secciones.toReversed(),
      { capituloId: "c9", titulo: "Vacía", tipo: "contenido", orden: 9, bloques: [] },
    ] };
    expect(construirLineaDeTiempo(desordenado).tramos.map(({ bloqueId }) => bloqueId)).toEqual(["b1", "b2", "b3", "b4"]);
    expect(construirLineaDeTiempo(desordenado).partes).toHaveLength(3);
  });

  it("convierte posición global a parte, bloque, segundo y párrafo", () => {
    const linea = construirLineaDeTiempo(planDeEjemplo());
    expect(ubicar(linea, 30.7)).toMatchObject({ segundoEnBloque: 30.7, parrafo: 0, parte: { capituloId: "c1" } });
    expect(ubicar(linea, 30.8)).toMatchObject({ parrafo: 1 });
    expect(ubicar(linea, 85)).toMatchObject({ tramo: { bloqueId: "b2" }, segundoEnBloque: 25, segundoEnParte: 85, parrafo: 3 });
    expect(ubicar(linea, 150)).toMatchObject({ tramo: { bloqueId: "b3" }, parte: { capituloId: "c2" }, segundoEnParte: 50, parrafo: 0 });
    expect(ubicar(linea, -5)?.tramo.bloqueId).toBe("b1");
    expect(ubicar(linea, 9999)).toMatchObject({ tramo: { bloqueId: "b4" }, segundoEnBloque: 50 });
    expect(ubicar(construirLineaDeTiempo({ ...planDeEjemplo(), secciones: [] }), 0)).toBeNull();
  });

  it("convierte de bloque y segundo a posición global y de párrafo a su inicio", () => {
    const linea = construirLineaDeTiempo(planDeEjemplo());
    expect(posicionGlobal(linea, "b2", 10)).toBe(70);
    expect(posicionGlobal(linea, "b2", 999)).toBe(100);
    expect(posicionGlobal(linea, "nada", 1)).toBeNull();
    expect(ubicarEnBloque(linea, "b2", 25)).toMatchObject({ parrafo: 3, segundoEnParte: 85 });
    expect(inicioDeParrafo(linea, "c1", 1)).toBe(30.8);
    expect(inicioDeParrafo(linea, "c1", 3)).toBe(80);
    expect(inicioDeParrafo(linea, "c2", 1)).toBe(100);
    expect(inicioDeParrafo(linea, "c2", 7)).toBeNull();
  });

  it("recalcula al llegar un plan nuevo con el bloque ya listo", () => {
    const plan = planDeEjemplo();
    const nuevo: PlanLectura = { ...plan, secciones: plan.secciones.map((seccion) => seccion.capituloId !== "c2" ? seccion : {
      ...seccion, bloques: [bloque("b3", "c2", 0, { estado: "listo", duracion: 70, duracionesParrafos: [35, 35], bytes: 9 })],
    }) };
    const linea = construirLineaDeTiempo(nuevo);
    expect(linea.duracionTotal).toBe(220);
    expect(posicionGlobal(linea, "b4", 0)).toBe(170);
    expect(linea.cortes).toEqual([100, 170]);
  });

  it("ubica un avance guardado por párrafo y segundo dentro de la parte", () => {
    const linea = construirLineaDeTiempo(planDeEjemplo());
    expect(ubicarAvance(linea, { capituloId: "c1", parrafo: 3, segundo: 85 })).toBe(85);
    expect(ubicarAvance(linea, { capituloId: "c1", parrafo: 3, segundo: 10 })).toBe(80);
    expect(ubicarAvance(linea, { capituloId: "c2", parrafo: 1, segundo: 40 })).toBe(100);
    expect(ubicarAvance(linea, { capituloId: "c1", parrafo: 99, segundo: 40 })).toBe(40);
    expect(ubicarAvance(linea, { capituloId: "otra", parrafo: 0, segundo: 0 })).toBeNull();
  });

  it("clasifica los tramos para la barra y separa lo ya reproducido", () => {
    const linea = construirLineaDeTiempo(planDeEjemplo());
    expect(segmentosDeBarra(linea, 75)).toEqual([
      { inicio: 0, fin: 60, clase: "reproducido", estimado: false },
      { inicio: 60, fin: 75, clase: "reproducido", estimado: false },
      { inicio: 75, fin: 100, clase: "listo", estimado: false },
      { inicio: 100, fin: 200, clase: "generando", estimado: true },
      { inicio: 200, fin: 250, clase: "sin-generar", estimado: true },
    ]);
    expect(segmentosDeBarra(linea, 0).map(({ clase }) => clase)).toEqual(["listo", "listo", "generando", "sin-generar"]);
  });

  it("fusiona los tramos contiguos del mismo estado en líneas continuas", () => {
    const linea = construirLineaDeTiempo(planDeEjemplo());
    expect(tramosContinuos(segmentosDeBarra(linea, 75))).toEqual([
      { inicio: 0, fin: 75, clase: "reproducido" },
      { inicio: 75, fin: 100, clase: "listo" },
    ]);
    expect(tramosContinuos(segmentosDeBarra(linea, 0))).toEqual([{ inicio: 0, fin: 100, clase: "listo" }]);
    expect(tramosContinuos([])).toEqual([]);
    expect(duracionEstimada(linea)).toBe(true);
  });

  it("detecta si quedan bloques sin generar", () => {
    expect(hayBloquesPendientes(planDeEjemplo())).toBe(true);
    const plan = planDeEjemplo();
    const todos: PlanLectura = { ...plan, secciones: plan.secciones.map((seccion) => ({
      ...seccion, bloques: seccion.bloques.map((dato) => ({ ...dato, estado: "listo" as const, duracion: 10, duracionesParrafos: [10], bytes: 1 })),
    })) };
    expect(hayBloquesPendientes(todos)).toBe(false);
  });

  it("convierte un toque en posición y da formato al tiempo", () => {
    expect(posicionDeToque(50, 200, 100)).toBe(25);
    expect(posicionDeToque(-5, 200, 100)).toBe(0);
    expect(posicionDeToque(999, 200, 100)).toBe(100);
    expect(posicionDeToque(10, 0, 100)).toBe(0);
    expect(formatearTiempo(75.9)).toBe("1:15");
    expect(formatearTiempo(3725)).toBe("1:02:05");
    expect(describirTiempo(5400)).toBe("1 h 30 min");
    expect(describirTiempo(45)).toBe("45 s");
  });
});
