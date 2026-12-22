import { describe, expect, it, vi } from "vitest";
import { crearMotorEnMemoria } from "../src/datos/motor-en-memoria";
import { crearReproductor, type CapituloReproductor } from "../src/dominio/reproductor";
import type { Avance } from "../src/dominio/biblioteca";

const primero = { id: "c1", titulo: "Uno", parrafos: ["Inicio", "Desarrollo", "Final"] };
const segundo = { id: "c2", titulo: "Dos", parrafos: ["Otro capítulo"] };
const capitulos = [primero, segundo];
const pista = { uri: "file:///uno.m4a", duracion: 56, duracionesParrafos: [12.8, 18.2, 25] };

function escenario(opciones: { avance?: Avance; descargado?: boolean } = {}) {
  let ahora = 0;
  let velocidadGuardada = 1.25;
  const avances: Avance[] = [];
  const motor = crearMotorEnMemoria();
  const obtenerAudio = (capitulo: CapituloReproductor) => Promise.resolve(capitulo.id === primero.id ? pista
    : opciones.descargado ? { uri: "file:///dos.m4a", duracion: 20, duracionesParrafos: [20] } : null);
  const reproductor = crearReproductor({
    libro: { id: "l1", titulo: "Ensayo" },
    capitulos,
    capituloInicial: opciones.avance?.capituloId ?? primero.id,
    avance: opciones.avance ?? null,
    velocidad: 1.25,
    reloj: () => ahora,
    motor,
    obtenerAudio,
    guardarAvance: (avance) => { avances.push(avance); return Promise.resolve(); },
    guardarVelocidad: (velocidad) => { velocidadGuardada = velocidad; return Promise.resolve(); },
  });
  return {
    reproductor, motor, avances,
    reloj: (ms: number) => { ahora = ms; },
    velocidad: () => velocidadGuardada,
  };
}

describe("reproductor", () => {
  it("reanuda el capítulo y segundo guardados, sin empezar hasta pulsar reproducir", async () => {
    const avance = { libroId: "l1", capituloId: "c2", parrafo: 0, segundo: 14, fecha: new Date(0).toISOString() };
    const { reproductor, motor } = escenario({ avance, descargado: true });
    await reproductor.abrir();
    expect(reproductor.leer()).toMatchObject({ estado: "pausado", capitulo: segundo, segundo: 14, parrafoActivo: 0 });
    expect(motor.leer()).toMatchObject({ segundo: 14, reproduciendo: false, velocidad: 1.25 });
  });

  it("usa los límites exactos de las duraciones y permite saltar en ambas direcciones", async () => {
    const { reproductor, motor } = escenario();
    await reproductor.abrir();
    await reproductor.alternar();
    await motor.informar(12.799);
    expect(reproductor.leer().parrafoActivo).toBe(0);
    await motor.informar(12.8);
    expect(reproductor.leer().parrafoActivo).toBe(1);
    await reproductor.saltarParrafo(1);
    expect(motor.leer().segundo).toBe(31);
    await reproductor.saltarParrafo(-1);
    expect(motor.leer().segundo).toBe(12.8);
    await reproductor.irAParrafo(0);
    await reproductor.saltarSegundos(-15);
    expect(motor.leer().segundo).toBe(0);
    await reproductor.saltarSegundos(30);
    expect(motor.leer().segundo).toBe(30);
    await reproductor.saltarSegundos(30);
    expect(motor.leer().segundo).toBe(56);
  });

  it("guarda cada diez segundos de reloj, al pausar y al cambiar de capítulo", async () => {
    const { reproductor, motor, avances, reloj } = escenario({ descargado: true });
    await reproductor.abrir();
    await reproductor.alternar();
    reloj(9_999);
    await motor.informar(11);
    expect(avances).toHaveLength(0);
    reloj(10_000);
    await motor.informar(14);
    await reproductor.alternar();
    await reproductor.saltarCapitulo(1);
    expect(avances.map(({ capituloId, parrafo, segundo }) => [capituloId, parrafo, segundo]))
      .toEqual([["c1", 1, 14], ["c1", 1, 14], ["c2", 0, 0]]);
    await reproductor.saltarCapitulo(-1);
    expect(reproductor.leer()).toMatchObject({ capitulo: primero, segundo: 0, estado: "pausado" });
  });

  it("continúa automáticamente solo si el siguiente capítulo está guardado", async () => {
    const guardado = escenario({ descargado: true });
    const faltante = escenario();
    for (const { reproductor, motor } of [guardado, faltante]) {
      await reproductor.abrir();
      await reproductor.alternar();
      await motor.informar(56, "fin");
    }
    expect(guardado.reproductor.leer()).toMatchObject({ capitulo: segundo, estado: "reproduciendo", segundo: 0 });
    expect(guardado.avances.at(-1)).toMatchObject({ capituloId: "c2", segundo: 0 });
    expect(faltante.reproductor.leer()).toMatchObject({ capitulo: segundo, estado: "terminado", descargado: false });
    expect(faltante.reproductor.leer().aviso).toContain("Descarga");
    expect(faltante.motor.leer().reproduciendo).toBe(false);
  });

  it("aplica y guarda la velocidad, y no reanuda al interrumpirse", async () => {
    const { reproductor, motor, avances, velocidad } = escenario();
    await reproductor.abrir();
    await reproductor.cambiarVelocidad(1.5);
    expect(velocidad()).toBe(1.5);
    expect(motor.leer().velocidad).toBe(1.5);
    await reproductor.alternar();
    await motor.informar(9, "pausa");
    expect(reproductor.leer().estado).toBe("pausado");
    expect(motor.leer().reproduciendo).toBe(false);
    expect(avances.at(-1)).toMatchObject({ segundo: 9 });
  });

  it("detiene la reproducción al vencer el contador con el reloj inyectado", async () => {
    const { reproductor, motor, reloj } = escenario();
    await reproductor.abrir();
    await reproductor.alternar();
    await reproductor.programarApagado(15);
    reloj(899_999);
    await motor.informar(40);
    expect(reproductor.leer().estado).toBe("reproduciendo");
    reloj(900_000);
    await motor.informar(41);
    expect(reproductor.leer()).toMatchObject({ estado: "pausado", segundo: 41, apagarEn: null });
    expect(motor.leer().reproduciendo).toBe(false);
  });

  it("no muestra reproducción activa si Android no puede iniciar el audio", async () => {
    const { reproductor, motor } = escenario();
    vi.spyOn(motor, "reproducir").mockRejectedValueOnce(new Error("Audio no disponible"));
    await reproductor.abrir();
    await reproductor.alternar();
    expect(reproductor.leer()).toMatchObject({ estado: "pausado", descargado: true });
    expect(reproductor.leer().aviso).toContain("No se pudo iniciar");
  });

  it("avanza al capítulo siguiente sin reproducirlo si se cumple el contador en el mismo instante", async () => {
    const { reproductor, motor, reloj, avances } = escenario({ descargado: true });
    await reproductor.abrir();
    await reproductor.alternar();
    await reproductor.programarApagado(15);
    reloj(900_000);
    await motor.informar(56, "fin");
    expect(reproductor.leer()).toMatchObject({ capitulo: segundo, estado: "pausado", apagarEn: null });
    expect(avances.at(-1)).toMatchObject({ capituloId: segundo.id, segundo: 0 });
    expect(motor.leer().reproduciendo).toBe(false);
  });
});
