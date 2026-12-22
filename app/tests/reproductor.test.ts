import type { PlanLectura } from "@lector/contratos";
import { describe, expect, it, vi } from "vitest";
import { crearMotorEnMemoria } from "../src/datos/motor-en-memoria";
import type { Avance } from "../src/dominio/biblioteca";
import { crearReproductor, type FuenteDeBloques, type RegistroDeEscucha } from "../src/dominio/reproductor";
import { planDeEjemplo } from "./plan-ejemplo";

const textos = [
  { id: "c1", titulo: "Uno", parrafos: ["a", "b", "c", "d"] },
  { id: "c2", titulo: "Dos", parrafos: ["e", "<b>f</b>"] },
  { id: "c3", titulo: "Tres", parrafos: ["g", "h"] },
];

function listoEn(plan: PlanLectura, ids: string[]): PlanLectura {
  return { ...plan, secciones: plan.secciones.map((seccion) => ({
    ...seccion,
    bloques: seccion.bloques.map((dato) => ids.includes(dato.id) && dato.estado !== "listo"
      ? { ...dato, estado: "listo" as const, duracion: 20, duracionesParrafos: [10, 10], bytes: 5 } : dato),
  })) };
}

function escenario(opciones: { avance?: Avance; descargados?: string[]; plan?: PlanLectura } = {}) {
  let ahora = 0;
  const avances: Avance[] = [];
  const escuchas: { capituloId: string; parrafo: number }[] = [];
  const tiempo: number[] = [];
  const terminados: string[] = [];
  const archivos = new Set(opciones.descargados ?? ["b1", "b2"]);
  const oyentes = new Set<() => void>();
  const asegurados: string[][] = [];
  let planServidor = opciones.plan ?? planDeEjemplo();
  const tareas: (() => void)[] = [];
  const motor = crearMotorEnMemoria();
  const fuente: FuenteDeBloques = {
    uriLocal: (id) => Promise.resolve(archivos.has(id) ? `file:///${id}.m4a` : null),
    asegurar: (_libro, bloques) => { asegurados.push(bloques.map(({ id }) => id)); },
    descartar: (id) => { archivos.delete(id); return Promise.resolve(); },
    suscribir: (avisar) => { oyentes.add(avisar); return () => { oyentes.delete(avisar); }; },
  };
  const registro: RegistroDeEscucha = {
    registrarTiempoEscuchado: (segundos) => { tiempo.push(segundos); },
    marcarLibroTerminado: (id) => { terminados.push(id); },
  };
  const reproductor = crearReproductor({
    libro: { id: "l1", titulo: "Ensayo" },
    plan: planServidor,
    partes: textos,
    avance: opciones.avance ?? null,
    velocidad: 1.25,
    reloj: () => ahora,
    temporizador: (accion) => { tareas.push(accion); return () => undefined; },
    motor, fuente, registro,
    obtenerPlan: () => Promise.resolve(planServidor),
    informarEscucha: (_libro, solicitud) => { escuchas.push(solicitud); return Promise.resolve(); },
    guardarAvance: (avance) => { avances.push(avance); return Promise.resolve(); },
    guardarVelocidad: () => Promise.resolve(),
  });
  return {
    reproductor, motor, avances, escuchas, tiempo, terminados, asegurados,
    reloj: (ms: number) => { ahora = ms; },
    publicar: async (ids: string[], descargar = true) => {
      planServidor = listoEn(planServidor, ids);
      if (descargar) for (const id of ids) archivos.add(id);
      await reproductor.actualizarPlan();
      for (const avisar of oyentes) avisar();
      await Promise.resolve();
    },
    sondear: async () => { tareas.at(-1)?.(); await Promise.resolve(); },
    tareas,
  };
}

async function vaciar() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe("reproductor por bloques", () => {
  it("reanuda desde el avance guardado sin empezar a sonar e informa el punto de escucha al abrir", async () => {
    const avance = { libroId: "l1", capituloId: "c1", parrafo: 3, segundo: 85, fecha: new Date(0).toISOString() };
    const { reproductor, motor, escuchas } = escenario({ avance });
    await reproductor.abrir();
    expect(reproductor.leer()).toMatchObject({ estado: "pausado", posicion: 85, parrafoActivo: 3, parte: { capituloId: "c1" } });
    expect(motor.leer()).toMatchObject({ uri: "file:///b2.m4a", segundo: 25, reproduciendo: false, velocidad: 1.25 });
    expect(escuchas).toEqual([{ capituloId: "c1", parrafo: 3, vozId: "v1" }]);
  });

  it("encadena al siguiente bloque listo sin pasar por esperas y precarga el siguiente", async () => {
    const { reproductor, motor } = escenario();
    await reproductor.abrir();
    await reproductor.alternar();
    await vaciar();
    expect(motor.leer().precargados).toContain("file:///b2.m4a");
    await motor.informar(60, "fin");
    expect(reproductor.leer()).toMatchObject({ estado: "reproduciendo", tramo: { bloqueId: "b2" }, posicion: 60 });
    expect(motor.leer()).toMatchObject({ uri: "file:///b2.m4a", reproduciendo: true });
  });

  it("espera en generando si el siguiente no está listo y reanuda solo cuando está listo y descargado", async () => {
    const { reproductor, motor, publicar } = escenario();
    await reproductor.abrir();
    await reproductor.alternar();
    await motor.informar(60, "fin");
    await motor.informar(40, "fin");
    expect(reproductor.leer()).toMatchObject({ estado: "generando", tramo: { bloqueId: "b3" }, estimado: true });
    expect(motor.leer().reproduciendo).toBe(false);
    await publicar(["b3"], false);
    expect(reproductor.leer().estado).toBe("descargando");
    await publicar(["b3"]);
    await vaciar();
    expect(reproductor.leer()).toMatchObject({ estado: "reproduciendo", tramo: { bloqueId: "b3" } });
    expect(motor.leer().uri).toBe("file:///b3.m4a");
  });

  it("al saltar a un bloque sin generar muestra generando, avisa al servidor y reproduce al estar disponible", async () => {
    const { reproductor, motor, escuchas, publicar, asegurados } = escenario();
    await reproductor.abrir();
    await reproductor.saltarA(210);
    expect(reproductor.leer()).toMatchObject({ estado: "generando", tramo: { bloqueId: "b4" }, estimado: true });
    expect(escuchas.at(-1)).toEqual({ capituloId: "c3", parrafo: 0, vozId: "v1" });
    expect(asegurados.at(-1)?.[0]).toBe("b4");
    await publicar(["b4"]);
    await vaciar();
    expect(reproductor.leer()).toMatchObject({ estado: "reproduciendo", tramo: { bloqueId: "b4" } });
    expect(motor.leer().segundo).toBeCloseTo(4, 5);
  });

  it("calcula el párrafo activo con las duraciones del bloque y salta por párrafo y por parte", async () => {
    const { reproductor, motor } = escenario({ descargados: ["b1", "b2", "b3", "b4"] });
    await reproductor.abrir();
    await reproductor.alternar();
    await motor.informar(30.7);
    expect(reproductor.leer().parrafoActivo).toBe(0);
    await motor.informar(30.8);
    expect(reproductor.leer().parrafoActivo).toBe(1);
    await reproductor.saltarParrafo(1);
    expect(reproductor.leer().posicion).toBe(60);
    await reproductor.saltarParte(1);
    expect(reproductor.leer()).toMatchObject({ parte: { capituloId: "c2" } });
    await reproductor.saltarParte(-1);
    expect(reproductor.leer()).toMatchObject({ parte: { capituloId: "c1" }, posicion: 0 });
    await reproductor.irAParrafo(3);
    expect(reproductor.leer().posicion).toBe(80);
    await reproductor.saltarSegundos(-15);
    expect(reproductor.leer().posicion).toBe(65);
    await reproductor.saltarSegundos(30);
    expect(reproductor.leer().posicion).toBe(95);
  });

  it("guarda el avance cada diez segundos, al pausar, al saltar y al cambiar de parte", async () => {
    const { reproductor, motor, avances, reloj, escuchas } = escenario({ descargados: ["b1", "b2", "b3"], plan: listoEn(planDeEjemplo(), ["b3"]) });
    await reproductor.abrir();
    await reproductor.alternar();
    reloj(9_999);
    await motor.informar(11);
    expect(avances).toHaveLength(0);
    reloj(10_000);
    await motor.informar(14);
    expect(avances).toHaveLength(1);
    await reproductor.alternar();
    expect(avances.at(-1)).toMatchObject({ capituloId: "c1", parrafo: 0, segundo: 14 });
    await reproductor.saltarParte(1);
    expect(avances.at(-1)).toMatchObject({ capituloId: "c2", segundo: 0 });
    expect(escuchas.at(-1)).toMatchObject({ capituloId: "c2" });
  });

  it("informa el punto de escucha cada treinta segundos reproduciendo", async () => {
    const { reproductor, motor, reloj, escuchas } = escenario();
    await reproductor.abrir();
    await reproductor.alternar();
    const antes = escuchas.length;
    reloj(29_999);
    await motor.informar(5);
    expect(escuchas).toHaveLength(antes);
    reloj(30_000);
    await motor.informar(6);
    expect(escuchas).toHaveLength(antes + 1);
  });

  it("registra el tiempo escuchado y marca el libro terminado al acabar el último bloque", async () => {
    const todos = ["b1", "b2", "b3", "b4"];
    const { reproductor, motor, tiempo, terminados, reloj } = escenario({ descargados: todos, plan: listoEn(planDeEjemplo(), todos) });
    await reproductor.abrir();
    await reproductor.alternar();
    reloj(5_000);
    await reproductor.alternar();
    expect(tiempo).toEqual([5]);
    await reproductor.alternar();
    await reproductor.saltarA(10_000);
    await motor.informar(20, "fin");
    expect(reproductor.leer().estado).toBe("terminado");
    expect(terminados).toEqual(["l1"]);
    await reproductor.alternar();
    expect(reproductor.leer()).toMatchObject({ estado: "reproduciendo", posicion: 0 });
  });

  it("una pausa del sistema no reanuda sola, y el contador de apagado detiene con el reloj inyectado", async () => {
    const { reproductor, motor, reloj } = escenario();
    await reproductor.abrir();
    await reproductor.alternar();
    await motor.informar(9, "pausa");
    expect(reproductor.leer().estado).toBe("pausado");
    expect(motor.leer().reproduciendo).toBe(false);
    await reproductor.alternar();
    await reproductor.programarApagado(15);
    reloj(899_999);
    await motor.informar(40);
    expect(reproductor.leer().estado).toBe("reproduciendo");
    reloj(900_000);
    await motor.informar(41);
    expect(reproductor.leer()).toMatchObject({ estado: "pausado", apagarEn: null, aviso: "Terminó el contador de apagado." });
  });

  it("cambia la velocidad conservando el estado y recalcula la línea al llegar un plan nuevo", async () => {
    const { reproductor, motor, publicar } = escenario();
    await reproductor.abrir();
    await reproductor.cambiarVelocidad(1.5);
    expect(motor.leer().velocidad).toBe(1.5);
    expect(reproductor.leer().duracionTotal).toBe(250);
    await publicar(["b4"], false);
    expect(reproductor.leer().duracionTotal).toBe(220);
  });

  it("descarta un archivo que no se puede abrir y lo vuelve a esperar", async () => {
    const { reproductor, motor } = escenario();
    motor.fallarProximaCarga();
    await reproductor.abrir();
    expect(reproductor.leer().estado).toBe("descargando");
    await reproductor.reintentar();
    expect(reproductor.leer().estado).toBe("descargando");
  });

  it("muestra el texto como dato plano y sigue el plan por partes", async () => {
    const { reproductor } = escenario();
    await reproductor.abrir();
    await reproductor.saltarParte(1);
    expect(reproductor.leer().parrafos).toEqual(["e", "<b>f</b>"]);
    const avisar = vi.fn();
    reproductor.suscribir(avisar);
    reproductor.cerrar();
    await reproductor.saltarParte(1);
    expect(avisar).not.toHaveBeenCalled();
  });
});
