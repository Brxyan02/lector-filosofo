import type { Bloque } from "@lector/contratos";
import { describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../src/api";
import { crearArchivosBloquesMemoria, crearRepositorioBloquesMemoria } from "../src/datos/bloques-memoria";
import { bloquesDeVentana, crearGestorDescargasBloques, type OrigenDeBloques } from "../src/dominio/descargas-bloques";
import { bloque as crearBloque, planDeEjemplo } from "./plan-ejemplo";

const listo = (id: string, bytes: number): Bloque => crearBloque(id, "c1", Number(id.slice(1)), {
  estado: "listo", duracion: 10, duracionesParrafos: [10], bytes,
});

function origen(contenidos: Record<string, number[]>, fallos = new Set<string>()): OrigenDeBloques & { llamadas: string[] } {
  const llamadas: string[] = [];
  return {
    llamadas,
    async descargarBloqueEn(bloqueId, escribir, { bytesEsperados }) {
      llamadas.push(bloqueId);
      const datos = new Uint8Array(contenidos[bloqueId] ?? []);
      let posicion = 0;
      for (const byte of datos) {
        await escribir(new Uint8Array([byte]), posicion);
        posicion++;
        if (fallos.has(bloqueId) && posicion === 1) throw new ErrorApi("RED_NO_DISPONIBLE", "Corte");
      }
      if (datos.byteLength !== bytesEsperados) throw new ErrorApi("RESPUESTA_INVALIDA", "Tamaño");
      return { desde: 0, bytesTotales: datos.byteLength };
    },
  };
}

function preparar(api: OrigenDeBloques | null, reloj = () => 0) {
  const archivos = crearArchivosBloquesMemoria();
  const repositorio = crearRepositorioBloquesMemoria();
  const gestor = crearGestorDescargasBloques({ api, archivos, repositorio, reloj, esperaReintentoMs: 1000 });
  return { archivos, repositorio, gestor };
}

describe("descargas por bloque", () => {
  it("descarga los bloques listos en orden y solo los marca guardados al verificar el tamaño", async () => {
    const { gestor, repositorio, archivos } = preparar(origen({ b1: [1, 2, 3], b2: [4, 5] }));
    const pendiente = crearBloque("b3", "c1", 3);
    await gestor.sincronizar("l1", [listo("b1", 3), listo("b2", 2), pendiente]);
    expect(await repositorio.listarBloques("l1")).toEqual([
      expect.objectContaining({ bloqueId: "b1", estado: "guardada", bytes: 3 }),
      expect.objectContaining({ bloqueId: "b2", estado: "guardada", bytes: 2 }),
    ]);
    expect(await gestor.uriLocal("b1")).toBe("file:///bloques/b1.m4a");
    expect(await gestor.uriLocal("b3")).toBeNull();
    expect(archivos.tamano("b2")).toBe(2);
    expect(await gestor.bytesDescargados()).toBe(5);
  });

  it("deja fallida y sin archivo una descarga cortada o de tamaño distinto", async () => {
    const api = origen({ b1: [1, 2, 3], b2: [1] }, new Set(["b1"]));
    const { gestor, repositorio, archivos } = preparar(api);
    await gestor.sincronizar("l1", [listo("b1", 3), listo("b2", 2)]);
    expect((await repositorio.listarBloques("l1")).map(({ bloqueId, estado, archivoLocal }) => [bloqueId, estado, archivoLocal]))
      .toEqual([["b1", "fallida", null], ["b2", "fallida", null]]);
    expect(archivos.tamano("b1")).toBe(0);
    expect(await gestor.uriLocal("b1")).toBeNull();
    expect(await gestor.bytesDescargados()).toBe(0);
  });

  it("reintenta desde cero tras la espera y no repite lo ya guardado", async () => {
    let ahora = 0;
    const fallos = new Set(["b1"]);
    const api = origen({ b1: [1, 2, 3] }, fallos);
    const { gestor } = preparar(api, () => ahora);
    await gestor.sincronizar("l1", [listo("b1", 3)]);
    await gestor.sincronizar("l1", [listo("b1", 3)]);
    expect(api.llamadas).toEqual(["b1"]);
    fallos.clear();
    ahora = 1000;
    await gestor.sincronizar("l1", [listo("b1", 3)]);
    expect(api.llamadas).toEqual(["b1", "b1"]);
    expect(await gestor.uriLocal("b1")).not.toBeNull();
    await gestor.sincronizar("l1", [listo("b1", 3)]);
    expect(api.llamadas).toHaveLength(2);
  });

  it("vuelve a descargar un bloque guardado cuyo archivo desapareció y avisa a los oyentes", async () => {
    const api = origen({ b1: [1, 2] });
    const { gestor, archivos } = preparar(api);
    const oyente = vi.fn();
    gestor.suscribir(oyente);
    await gestor.sincronizar("l1", [listo("b1", 2)]);
    archivos.borrar("b1");
    expect(await gestor.uriLocal("b1")).toBeNull();
    await gestor.sincronizar("l1", [listo("b1", 2)]);
    expect(api.llamadas).toEqual(["b1", "b1"]);
    expect(oyente).toHaveBeenCalledTimes(2);
  });

  it("sin servidor no descarga nada y mantiene lo guardado", async () => {
    const { gestor, repositorio } = preparar(null);
    await gestor.sincronizar("l1", [listo("b1", 2)]);
    expect(await repositorio.listarBloques("l1")).toEqual([]);
  });

  it("atiende la última solicitud sin descargar a la vez", async () => {
    const api = origen({ b1: [1], b2: [2], b3: [3] });
    const { gestor } = preparar(api);
    const primera = gestor.sincronizar("l1", [listo("b1", 1), listo("b2", 1)]);
    const segunda = gestor.sincronizar("l1", [listo("b3", 1)]);
    await Promise.all([primera, segunda]);
    expect(api.llamadas).toEqual(["b1", "b3"]);
  });

  it("reconcilia descargas interrumpidas y borra las de un libro", async () => {
    const { gestor, repositorio, archivos } = preparar(origen({ b1: [1, 2] }));
    await repositorio.guardarBloque({ bloqueId: "b9", libroId: "l1", capituloId: "c1", orden: 9, bytes: 5, estado: "descargando", archivoLocal: null });
    await gestor.sincronizar("l1", [listo("b1", 2)]);
    await gestor.reconciliar("l1");
    expect(await repositorio.obtenerBloque("b9")).toMatchObject({ estado: "fallida" });
    expect(await repositorio.obtenerBloque("b1")).toMatchObject({ estado: "guardada" });
    await gestor.borrarDeLibro("l1");
    expect(await repositorio.listarBloques("l1")).toEqual([]);
    expect(archivos.tamano("b1")).toBe(0);
    expect(await gestor.bytesDescargados()).toBe(0);
  });

  it("elige la ventana de escucha desde el bloque actual", () => {
    const plan = planDeEjemplo();
    expect(bloquesDeVentana(plan, "b2", 2).map(({ id }) => id)).toEqual(["b2", "b3"]);
    expect(bloquesDeVentana(plan, null, 1).map(({ id }) => id)).toEqual(["b1"]);
    expect(bloquesDeVentana(plan, "b4", 5).map(({ id }) => id)).toEqual(["b4"]);
  });

  it("descarga todos los bloques listos del libro sin ser reemplazado por la ventana de escucha", async () => {
    const { gestor, repositorio } = preparar(origen({ b1: [1], b2: [2, 3], b3: [4] }));
    const todos = [listo("b1", 1), listo("b2", 2), listo("b3", 1), crearBloque("b4", "c1", 4)];
    const total = gestor.descargarTodo("l1", todos);
    await gestor.sincronizar("l1", [todos[0]]);
    await total;
    expect((await repositorio.listarBloques("l1")).filter(({ estado }) => estado === "guardada").map(({ bloqueId }) => bloqueId))
      .toEqual(["b1", "b2", "b3"]);
    expect(gestor.descargandoTodo()).toBe(false);
  });
});
