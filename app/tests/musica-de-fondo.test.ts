import { describe, expect, it } from "vitest";
import { crearMusicaDeFondo, type MotorDeMusica } from "../src/dominio/musica-de-fondo";
import type { FaseReproductor } from "../src/dominio/reproductor";

function crearMotor() {
  const registro = {
    cargas: [] as string[], reproducciones: 0, pausas: 0, liberaciones: 0, volumen: -1, reproduciendo: false,
    historial: [] as number[], fallarCarga: false, fallarReproducir: false,
  };
  const motor: MotorDeMusica = {
    cargar(uri) {
      if (registro.fallarCarga) return Promise.reject(new Error("No se pudo abrir."));
      registro.cargas.push(uri);
      return Promise.resolve();
    },
    reproducir() {
      if (registro.fallarReproducir) return Promise.reject(new Error("No se pudo reproducir."));
      registro.reproducciones++;
      registro.reproduciendo = true;
      return Promise.resolve();
    },
    pausar() { registro.pausas++; registro.reproduciendo = false; },
    ponerVolumen(valor) { registro.volumen = valor; registro.historial.push(valor); },
    liberar() { registro.liberaciones++; registro.reproduciendo = false; },
  };
  return { motor, registro };
}

function crear(opciones: { volumen?: number; uri?: string | null } = {}) {
  const { motor, registro } = crearMotor();
  let ahora = 0;
  const tareas: { cuando: number; accion: () => void; activa: boolean }[] = [];
  const avisos: (string | null)[] = [];
  const musica = crearMusicaDeFondo({
    motor,
    volumen: opciones.volumen ?? 0.2,
    reloj: () => ahora,
    temporizador: (accion, ms) => {
      const tarea = { cuando: ahora + ms, accion, activa: true };
      tareas.push(tarea);
      return () => { tarea.activa = false; };
    },
    alAvisar: (aviso) => { avisos.push(aviso); },
  });
  const avanzar = async (ms: number) => {
    const fin = ahora + ms;
    for (;;) {
      const siguiente = tareas.filter((tarea) => tarea.activa && tarea.cuando <= fin).sort((a, b) => a.cuando - b.cuando).at(0);
      if (siguiente === undefined) break;
      siguiente.activa = false;
      ahora = Math.max(ahora, siguiente.cuando);
      siguiente.accion();
      await vaciar();
    }
    ahora = fin;
  };
  const fase = async (valor: FaseReproductor) => { musica.cambiarFase(valor); await vaciar(); };
  return { musica, registro, avisos, avanzar, fase, pendientes: () => tareas.filter((tarea) => tarea.activa).length, uri: opciones.uri };
}

async function vaciar() {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

const cancion = "file:///musica/m1.m4a";

describe("música de fondo", () => {
  it("no suena mientras la narración no reproduce", async () => {
    const { musica, registro, fase } = crear();
    musica.usarCancion(cancion);
    await fase("pausado");
    await fase("generando");
    expect(registro.reproducciones).toBe(0);
    expect(registro.cargas).toEqual([]);
  });

  it("arranca con fundido de entrada de un segundo hasta el volumen de fondo", async () => {
    const { musica, registro, fase, avanzar } = crear({ volumen: 0.2 });
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    expect(registro.cargas).toEqual([cancion]);
    expect(registro.reproduciendo).toBe(true);
    expect(registro.volumen).toBe(0);
    await avanzar(500);
    expect(registro.volumen).toBeCloseTo(0.1, 2);
    await avanzar(500);
    expect(registro.volumen).toBeCloseTo(0.2, 5);
    const subida = registro.historial.every((valor, indice, lista) => indice === 0 || valor >= (lista.at(indice - 1) ?? 0));
    expect(subida).toBe(true);
  });

  it("al pausar baja con fundido de 0,6 s y solo entonces pausa el reproductor", async () => {
    const { musica, registro, fase, avanzar } = crear({ volumen: 0.2 });
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    await fase("pausado");
    expect(registro.pausas).toBe(0);
    await avanzar(300);
    expect(registro.volumen).toBeCloseTo(0.1, 2);
    expect(registro.pausas).toBe(0);
    await avanzar(300);
    expect(registro.volumen).toBe(0);
    expect(registro.pausas).toBe(1);
    expect(registro.reproduciendo).toBe(false);
  });

  it.each<FaseReproductor>(["pausado", "generando", "descargando", "terminado"])("se detiene cuando la narración está en %s", async (estado) => {
    const { musica, registro, fase, avanzar } = crear();
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    await fase(estado);
    await avanzar(600);
    expect(registro.reproduciendo).toBe(false);
  });

  it("sigue sonando mientras la narración cambia de bloque (cargando)", async () => {
    const { musica, registro, fase, avanzar } = crear();
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    await fase("cargando");
    await avanzar(2000);
    expect(registro.reproduciendo).toBe(true);
    expect(registro.pausas).toBe(0);
  });

  it("si se reanuda durante el fundido de salida sube desde el volumen actual sin recargar", async () => {
    const { musica, registro, fase, avanzar } = crear({ volumen: 0.4 });
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    await fase("pausado");
    await avanzar(300);
    const intermedio = registro.volumen;
    expect(intermedio).toBeGreaterThan(0);
    expect(intermedio).toBeLessThan(0.4);
    await fase("reproduciendo");
    await avanzar(1000);
    expect(registro.volumen).toBeCloseTo(0.4, 5);
    expect(registro.pausas).toBe(0);
    expect(registro.cargas).toHaveLength(1);
    expect(registro.reproducciones).toBe(2);
    expect(registro.reproduciendo).toBe(true);
  });

  it("aplica un cambio de volumen al instante cuando ya suena", async () => {
    const { musica, registro, fase, avanzar } = crear({ volumen: 0.2 });
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    musica.cambiarVolumen(0.5);
    expect(registro.volumen).toBe(0.5);
  });

  it("si el volumen cambia durante el fundido de entrada termina en el nuevo volumen", async () => {
    const { musica, registro, fase, avanzar } = crear({ volumen: 0.2 });
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(400);
    musica.cambiarVolumen(0.6);
    await avanzar(1000);
    expect(registro.volumen).toBeCloseTo(0.6, 5);
  });

  it("limita el volumen entre 0 y 1", async () => {
    const { musica, registro, fase, avanzar } = crear();
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    musica.cambiarVolumen(3);
    expect(registro.volumen).toBe(1);
    musica.cambiarVolumen(-1);
    expect(registro.volumen).toBe(0);
  });

  it("elegir una canción con la narración sonando empieza a sonar con fundido", async () => {
    const { musica, registro, fase, avanzar } = crear();
    await fase("reproduciendo");
    expect(registro.reproducciones).toBe(0);
    musica.usarCancion(cancion);
    await vaciar();
    await avanzar(1000);
    expect(registro.reproduciendo).toBe(true);
    expect(registro.volumen).toBeCloseTo(0.2, 5);
  });

  it("sin música baja con fundido y pausa", async () => {
    const { musica, registro, fase, avanzar } = crear();
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    musica.usarCancion(null);
    await vaciar();
    await avanzar(600);
    expect(registro.reproduciendo).toBe(false);
  });

  it("cambiar de canción carga la nueva y la hace entrar con fundido", async () => {
    const { musica, registro, fase, avanzar } = crear();
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(1000);
    musica.usarCancion("file:///musica/m2.m4a");
    await vaciar();
    expect(registro.cargas).toEqual([cancion, "file:///musica/m2.m4a"]);
    expect(registro.volumen).toBe(0);
    await avanzar(1000);
    expect(registro.volumen).toBeCloseTo(0.2, 5);
    expect(registro.reproduciendo).toBe(true);
  });

  it("si falla la carga avisa con discreción, no lanza y reintenta solo al elegir de nuevo", async () => {
    const { musica, registro, fase, avisos } = crear();
    registro.fallarCarga = true;
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("música");
    await fase("pausado");
    await fase("reproduciendo");
    expect(avisos).toHaveLength(1);
    registro.fallarCarga = false;
    musica.usarCancion(cancion);
    await vaciar();
    expect(registro.reproduciendo).toBe(true);
  });

  it("si falla reproducir avisa y no deja el estado a medias", async () => {
    const { musica, registro, fase, avisos } = crear();
    registro.fallarReproducir = true;
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    expect(avisos).toHaveLength(1);
    expect(registro.reproduciendo).toBe(false);
  });

  it("sin canción (uri nula) no hace nada ni avisa", async () => {
    const { musica, registro, fase, avisos } = crear();
    musica.usarCancion(null);
    await fase("reproduciendo");
    await fase("pausado");
    expect(registro.reproducciones).toBe(0);
    expect(avisos).toEqual([]);
  });

  it("se libera al cerrar: detiene fundidos, libera el motor e ignora cambios posteriores", async () => {
    const { musica, registro, fase, avanzar, pendientes } = crear();
    musica.usarCancion(cancion);
    await fase("reproduciendo");
    await avanzar(300);
    musica.liberar();
    expect(registro.liberaciones).toBeGreaterThan(0);
    expect(pendientes()).toBe(0);
    await fase("reproduciendo");
    await avanzar(2000);
    expect(registro.reproducciones).toBe(1);
  });

  it("sigue a la narración y deja de seguirla al desuscribirse", async () => {
    const { musica, registro, avanzar } = crear();
    let estado: FaseReproductor = "pausado";
    const oyentes = new Set<() => void>();
    const desuscribir = musica.seguir({
      leer: () => ({ estado }),
      suscribir: (avisar) => { oyentes.add(avisar); return () => { oyentes.delete(avisar); }; },
    });
    musica.usarCancion(cancion);
    estado = "reproduciendo";
    for (const avisar of oyentes) avisar();
    await vaciar();
    await avanzar(1000);
    expect(registro.reproduciendo).toBe(true);
    desuscribir();
    expect(oyentes.size).toBe(0);
  });
});
