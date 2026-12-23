import type { Cancion } from "@lector/contratos";
import { describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../src/api";
import { crearArchivosCancionesMemoria, crearRepositorioMusicaMemoria } from "../src/datos/musica-memoria";
import {
  crearGestorDeCanciones, crearServicioDeMusica, mensajeDeMusica, validarAudioSeleccionado, type OrigenDeCanciones,
} from "../src/dominio/musica";

const lluvia: Cancion = { id: "m1", nombre: "Lluvia", duracion: 60, bytes: 4 };
const mar: Cancion = { id: "m2", nombre: "Mar", duracion: 90, bytes: 3 };
const contenidos: Record<string, number[]> = { m1: [1, 2, 3, 4], m2: [7, 8, 9] };

function origen(fallarEnPosicion?: number) {
  const llamadas: { id: string; desde: number }[] = [];
  const borrar = vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined);
  const api: OrigenDeCanciones = {
    async descargarCancionEn(id, escribir, { desde, bytesEsperados }) {
      llamadas.push({ id, desde });
      const datos = contenidos[id] ?? [];
      for (let posicion = desde; posicion < datos.length; posicion++) {
        if (posicion === fallarEnPosicion) throw new ErrorApi("RED_NO_DISPONIBLE", "Corte");
        await escribir(new Uint8Array([datos[posicion] ?? 0]), posicion);
      }
      if (datos.length !== bytesEsperados) throw new ErrorApi("RESPUESTA_INVALIDA", "Tamaño");
      return { desde, bytesTotales: datos.length };
    },
    borrarCancion: (id) => borrar(id),
  };
  return { api, llamadas, borrar };
}

function preparar(fallarEnPosicion?: number, conApi = true) {
  const archivos = crearArchivosCancionesMemoria();
  const repositorio = crearRepositorioMusicaMemoria();
  const { api, llamadas, borrar } = origen(fallarEnPosicion);
  const gestor = crearGestorDeCanciones({ api: conApi ? api : null, archivos });
  const servicio = crearServicioDeMusica({ repositorio, gestor, api: conApi ? api : null });
  return { archivos, repositorio, api, llamadas, gestor, servicio, borrar };
}

describe("elecciones de música por libro", () => {
  it("guarda la canción elegida por libro y la quita con null", async () => {
    const { repositorio } = preparar();
    await repositorio.elegirCancion("l1", lluvia);
    await repositorio.elegirCancion("l2", lluvia);
    expect(await repositorio.obtenerEleccion("l1")).toEqual(lluvia);
    expect(await repositorio.contarUsos("m1")).toBe(2);
    await repositorio.elegirCancion("l1", null);
    expect(await repositorio.obtenerEleccion("l1")).toBeNull();
    expect(await repositorio.contarUsos("m1")).toBe(1);
  });

  it("limpia las elecciones de una canción borrada", async () => {
    const { repositorio } = preparar();
    await repositorio.elegirCancion("l1", lluvia);
    await repositorio.elegirCancion("l2", mar);
    await repositorio.borrarEleccionesDeCancion("m1");
    expect(await repositorio.obtenerEleccion("l1")).toBeNull();
    expect(await repositorio.obtenerEleccion("l2")).toEqual(mar);
  });
});

describe("descarga de canciones", () => {
  it("descarga a archivo local y verifica el tamaño", async () => {
    const { gestor, archivos } = preparar();
    expect(gestor.uriLocal(lluvia)).toBeNull();
    expect(await gestor.asegurar(lluvia)).toBe("file:///musica/m1.m4a");
    expect(archivos.tamano("m1")).toBe(4);
    expect(gestor.uriLocal(lluvia)).toBe("file:///musica/m1.m4a");
  });

  it("no vuelve a descargar lo que ya está completo", async () => {
    const { gestor, llamadas } = preparar();
    await gestor.asegurar(lluvia);
    await gestor.asegurar(lluvia);
    expect(llamadas).toHaveLength(1);
  });

  it("une las peticiones simultáneas de la misma canción", async () => {
    const { gestor, llamadas } = preparar();
    await Promise.all([gestor.asegurar(lluvia), gestor.asegurar(lluvia)]);
    expect(llamadas).toHaveLength(1);
  });

  it("reanuda desde el tamaño parcial tras un corte de red", async () => {
    const { gestor, llamadas, archivos } = preparar(2);
    await expect(gestor.asegurar(lluvia)).rejects.toMatchObject({ codigo: "RED_NO_DISPONIBLE" });
    expect(archivos.tamanoParcial("m1")).toBe(2);
    const reanudado = crearGestorDeCanciones({ api: origen().api, archivos });
    expect(await reanudado.asegurar(lluvia)).toBe("file:///musica/m1.m4a");
    expect(archivos.tamano("m1")).toBe(4);
    expect(llamadas.map(({ desde }) => desde)).toEqual([0]);
  });

  it("pide solo el tramo que falta al reanudar", async () => {
    const { gestor, llamadas, archivos } = preparar();
    archivos.sembrarParcial("m1", new Uint8Array([1, 2]));
    await gestor.asegurar(lluvia);
    expect(llamadas).toEqual([{ id: "m1", desde: 2 }]);
    expect(archivos.tamano("m1")).toBe(4);
  });

  it("descarta el parcial que ya es tan grande como la canción y empieza de nuevo", async () => {
    const { gestor, llamadas, archivos } = preparar();
    archivos.sembrarParcial("m1", new Uint8Array([9, 9, 9, 9, 9]));
    await gestor.asegurar(lluvia);
    expect(llamadas).toEqual([{ id: "m1", desde: 0 }]);
  });

  it("rechaza y borra el archivo si el tamaño no coincide con la lista", async () => {
    const { gestor, archivos } = preparar();
    await expect(gestor.asegurar({ ...lluvia, bytes: 9 })).rejects.toBeInstanceOf(ErrorApi);
    expect(archivos.existe("m1")).toBe(false);
  });

  it("falla con un mensaje claro sin servidor", async () => {
    const { gestor } = preparar(undefined, false);
    await expect(gestor.asegurar(lluvia)).rejects.toMatchObject({ codigo: "NO_VINCULADO" });
  });
});

describe("servicio de música", () => {
  it("elegir descarga la canción y guarda la elección", async () => {
    const { servicio, repositorio } = preparar();
    expect(await servicio.elegir("l1", lluvia)).toEqual({ uri: "file:///musica/m1.m4a", aviso: null });
    expect(await repositorio.obtenerEleccion("l1")).toEqual(lluvia);
  });

  it("si falla la descarga conserva la elección y avisa sin lanzar error", async () => {
    const { servicio, repositorio } = preparar(1);
    const resultado = await servicio.elegir("l1", lluvia);
    expect(resultado.uri).toBeNull();
    expect(resultado.aviso).toContain("solo la voz");
    expect(await repositorio.obtenerEleccion("l1")).toEqual(lluvia);
  });

  it("resolver usa el archivo local sin servidor", async () => {
    const { servicio, repositorio, archivos } = preparar();
    await servicio.elegir("l1", lluvia);
    const sinServidor = crearServicioDeMusica({ repositorio, gestor: crearGestorDeCanciones({ api: null, archivos }), api: null });
    expect(await sinServidor.resolver("l1")).toEqual({ uri: "file:///musica/m1.m4a", aviso: null });
  });

  it("resolver sin elección no devuelve canción ni aviso", async () => {
    const { servicio } = preparar();
    expect(await servicio.resolver("l1")).toEqual({ uri: null, aviso: null });
  });

  it("resolver reintenta la descarga pendiente y avisa si no hay servidor", async () => {
    const { repositorio, archivos } = preparar();
    await repositorio.elegirCancion("l1", lluvia);
    const sinServidor = crearServicioDeMusica({ repositorio, gestor: crearGestorDeCanciones({ api: null, archivos }), api: null });
    const resultado = await sinServidor.resolver("l1");
    expect(resultado.uri).toBeNull();
    expect(resultado.aviso).not.toBeNull();
  });

  it("sin música borra la elección y el archivo si nadie más lo usa", async () => {
    const { servicio, archivos, repositorio } = preparar();
    await servicio.elegir("l1", lluvia);
    await servicio.elegir("l1", null);
    expect(await repositorio.obtenerEleccion("l1")).toBeNull();
    expect(archivos.existe("m1")).toBe(false);
  });

  it("conserva el archivo mientras otro libro use la canción", async () => {
    const { servicio, archivos } = preparar();
    await servicio.elegir("l1", lluvia);
    await servicio.elegir("l2", lluvia);
    await servicio.elegir("l1", mar);
    expect(archivos.existe("m1")).toBe(true);
    await servicio.olvidarLibro("l2");
    expect(archivos.existe("m1")).toBe(false);
    expect(archivos.existe("m2")).toBe(true);
  });

  it("borrar un libro borra su elección", async () => {
    const { servicio, repositorio } = preparar();
    await servicio.elegir("l1", lluvia);
    await servicio.olvidarLibro("l1");
    expect(await repositorio.obtenerEleccion("l1")).toBeNull();
  });

  it("borrar una canción del servidor limpia las elecciones y el archivo", async () => {
    const { servicio, borrar, repositorio, archivos } = preparar();
    await servicio.elegir("l1", lluvia);
    await servicio.elegir("l2", lluvia);
    await servicio.elegir("l3", mar);
    await servicio.eliminarCancion("m1");
    expect(borrar).toHaveBeenCalledWith("m1");
    expect(await repositorio.obtenerEleccion("l1")).toBeNull();
    expect(await repositorio.obtenerEleccion("l2")).toBeNull();
    expect(await repositorio.obtenerEleccion("l3")).toEqual(mar);
    expect(archivos.existe("m1")).toBe(false);
  });

  it("si el servidor no borra la canción no cambia nada local", async () => {
    const { servicio, borrar, repositorio } = preparar();
    await servicio.elegir("l1", lluvia);
    borrar.mockRejectedValueOnce(new ErrorApi("RED_NO_DISPONIBLE", "Sin red"));
    await expect(servicio.eliminarCancion("m1")).rejects.toMatchObject({ codigo: "RED_NO_DISPONIBLE" });
    expect(await repositorio.obtenerEleccion("l1")).toEqual(lluvia);
  });
});

describe("selección de audio", () => {
  it("acepta audio de hasta 50 MB", () => {
    expect(() => { validarAudioSeleccionado("audio/mpeg", 1024); }).not.toThrow();
    expect(() => { validarAudioSeleccionado("audio/ogg", 50 * 1024 * 1024); }).not.toThrow();
    expect(() => { validarAudioSeleccionado(undefined, 10); }).not.toThrow();
  });

  it("rechaza otros tipos, vacíos, excesivos o sin tamaño con códigos claros", () => {
    expect(() => { validarAudioSeleccionado("application/pdf", 10); }).toThrow(expect.objectContaining({ codigo: "audio-no-admitido" }) as Error);
    expect(() => { validarAudioSeleccionado("audio/mpeg", 0); }).toThrow(expect.objectContaining({ codigo: "audio-vacio" }) as Error);
    expect(() => { validarAudioSeleccionado("audio/mpeg", 50 * 1024 * 1024 + 1); }).toThrow(expect.objectContaining({ codigo: "audio-demasiado-grande" }) as Error);
    expect(() => { validarAudioSeleccionado("audio/mpeg", undefined); }).toThrow(expect.objectContaining({ codigo: "AUDIO_INVALIDO" }) as Error);
  });

  it("muestra el mensaje del servidor si rechaza el audio y uno propio en otros fallos", () => {
    expect(mensajeDeMusica(new ErrorApi("audio-largo", "Dura más de 15 minutos.", 422), "Alternativo")).toBe("Dura más de 15 minutos.");
    expect(mensajeDeMusica(new ErrorApi("RED_NO_DISPONIBLE", "x"), "Alternativo")).toContain("servidor");
    expect(mensajeDeMusica(new Error("x"), "Alternativo")).toBe("Alternativo");
  });
});
