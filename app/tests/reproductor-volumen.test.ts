import { describe, expect, it } from "vitest";
import { crearMotorEnMemoria } from "../src/datos/motor-en-memoria";
import { crearReproductor } from "../src/dominio/reproductor";
import { planDeEjemplo } from "./plan-ejemplo";

function crear(volumen?: number) {
  const motor = crearMotorEnMemoria();
  const reproductor = crearReproductor({
    libro: { id: "l1", titulo: "Ensayo" },
    plan: planDeEjemplo(),
    partes: [{ id: "c1", titulo: "Uno", parrafos: ["a", "b", "c", "d"] }],
    avance: null,
    velocidad: 1,
    volumen,
    reloj: () => 0,
    temporizador: () => () => undefined,
    motor,
    fuente: {
      uriLocal: (id) => Promise.resolve(`file:///${id}.m4a`),
      asegurar: () => undefined,
      descartar: () => Promise.resolve(),
      suscribir: () => () => undefined,
    },
    obtenerPlan: () => Promise.resolve(planDeEjemplo()),
    informarEscucha: () => Promise.resolve(),
    guardarAvance: () => Promise.resolve(),
    guardarVelocidad: () => Promise.resolve(),
  });
  return { motor, reproductor };
}

describe("volumen de la narración", () => {
  it("aplica el volumen de lectura al abrir", async () => {
    const { motor, reproductor } = crear(0.6);
    await reproductor.abrir();
    expect(motor.leer().volumen).toBe(0.6);
  });

  it("no toca el volumen del motor si no se indica ninguno", async () => {
    const { motor, reproductor } = crear();
    await reproductor.abrir();
    expect(motor.leer().volumen).toBe(1);
  });

  it("refleja un cambio posterior y lo limita entre 0 y 1", async () => {
    const { motor, reproductor } = crear(0.6);
    await reproductor.abrir();
    reproductor.cambiarVolumen(0.3);
    expect(motor.leer().volumen).toBe(0.3);
    reproductor.cambiarVolumen(4);
    expect(motor.leer().volumen).toBe(1);
  });

  it("ignora cambios después de cerrar", async () => {
    const { motor, reproductor } = crear(0.6);
    await reproductor.abrir();
    reproductor.cerrar();
    reproductor.cambiarVolumen(0.1);
    expect(motor.leer().volumen).toBe(0.6);
  });
});
