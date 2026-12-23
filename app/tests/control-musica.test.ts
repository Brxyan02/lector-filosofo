import type { Cancion } from "@lector/contratos";
import { describe, expect, it, vi } from "vitest";
import { ErrorApi } from "../src/api";
import { crearArchivosCancionesMemoria, crearRepositorioMusicaMemoria } from "../src/datos/musica-memoria";
import { crearControlDeMusica } from "../src/dominio/control-musica";
import { crearGestorDeCanciones, crearServicioDeMusica } from "../src/dominio/musica";

const lluvia: Cancion = { id: "m1", nombre: "Lluvia", duracion: 60, bytes: 4 };
const mar: Cancion = { id: "m2", nombre: "Mar", duracion: 90, bytes: 3 };
const contenidos: Record<string, number[]> = { m1: [1, 2, 3, 4], m2: [7, 8, 9] };

function preparar(opciones: { sinApi?: boolean; falloLista?: boolean } = {}) {
  let canciones = [lluvia, mar];
  const usadas: (string | null)[] = [];
  const subir = vi.fn<(nombre: string, datos: ArrayBuffer) => Promise<Cancion>>();
  const seleccionar = vi.fn<() => Promise<{ nombre: string; contenido: ArrayBuffer } | null>>();
  const api = {
    listarCanciones: () => opciones.falloLista === true
      ? Promise.reject(new ErrorApi("RED_NO_DISPONIBLE", "x")) : Promise.resolve(canciones),
    subirCancion: subir,
    borrarCancion: (id: string) => { canciones = canciones.filter((valor) => valor.id !== id); return Promise.resolve(); },
    async descargarCancionEn(id: string, escribir: (datos: Uint8Array, posicion: number) => void | Promise<void>, { desde }: { desde: number }) {
      const datos = contenidos[id] ?? [];
      for (let posicion = desde; posicion < datos.length; posicion++) await escribir(new Uint8Array([datos[posicion] ?? 0]), posicion);
      return { desde, bytesTotales: datos.length };
    },
  };
  const archivos = crearArchivosCancionesMemoria();
  const repositorio = crearRepositorioMusicaMemoria();
  const gestor = crearGestorDeCanciones({ api, archivos });
  const servicio = crearServicioDeMusica({ repositorio, gestor, api });
  const control = crearControlDeMusica({
    libroId: "l1", servicio, api: opciones.sinApi === true ? null : api,
    musica: { usarCancion: (uri) => { usadas.push(uri); } }, seleccionar,
  });
  return { control, usadas, subir, seleccionar, repositorio, agregar: (valor: Cancion) => { canciones = [...canciones, valor]; } };
}

describe("control de la ventana de música", () => {
  it("carga la lista del servidor y la elección guardada", async () => {
    const { control, repositorio } = preparar();
    await repositorio.elegirCancion("l1", mar);
    expect(control.leer().canciones).toBeNull();
    await control.cargar();
    expect(control.leer()).toMatchObject({ canciones: [lluvia, mar], elegida: mar, error: null });
  });

  it("muestra un error claro si no se puede cargar la lista y conserva la elección", async () => {
    const { control, repositorio } = preparar({ falloLista: true });
    await repositorio.elegirCancion("l1", mar);
    await control.cargar();
    expect(control.leer().canciones).toEqual([]);
    expect(control.leer().elegida).toEqual(mar);
    expect(control.leer().error).toContain("servidor");
  });

  it("sin servidor vinculado pide vincular", async () => {
    const { control } = preparar({ sinApi: true });
    await control.cargar();
    expect(control.leer().error).toContain("Vincula");
  });

  it("elegir una canción la descarga, la guarda y la pone a sonar", async () => {
    const { control, usadas, repositorio } = preparar();
    await control.cargar();
    await control.elegir(lluvia);
    expect(control.leer().elegida).toEqual(lluvia);
    expect(usadas).toEqual(["file:///musica/m1.m4a"]);
    expect(await repositorio.obtenerEleccion("l1")).toEqual(lluvia);
  });

  it("sin música quita la canción y detiene el fondo", async () => {
    const { control, usadas } = preparar();
    await control.cargar();
    await control.elegir(lluvia);
    await control.elegir(null);
    expect(control.leer().elegida).toBeNull();
    expect(usadas.at(-1)).toBeNull();
  });

  it("si la descarga falla deja el aviso discreto y no usa música", async () => {
    const { control, usadas } = preparar();
    await control.cargar();
    await control.elegir({ ...lluvia, bytes: 9 });
    expect(usadas.at(-1)).toBeNull();
    expect(control.leer().aviso).toContain("solo la voz");
  });

  it("sube una canción, refresca la lista y no la elige sola", async () => {
    const { control, subir, seleccionar, agregar } = preparar();
    const nueva: Cancion = { id: "m3", nombre: "Viento", duracion: 30, bytes: 2 };
    seleccionar.mockResolvedValue({ nombre: "viento.mp3", contenido: new ArrayBuffer(2) });
    subir.mockImplementation(() => { agregar(nueva); return Promise.resolve(nueva); });
    await control.cargar();
    await control.subir();
    expect(subir).toHaveBeenCalledWith("viento.mp3", expect.any(ArrayBuffer));
    expect(control.leer().canciones).toContainEqual(nueva);
    expect(control.leer().elegida).toBeNull();
    expect(control.leer().ocupado).toBeNull();
  });

  it("no hace nada si se cancela el selector", async () => {
    const { control, subir, seleccionar } = preparar();
    seleccionar.mockResolvedValue(null);
    await control.subir();
    expect(subir).not.toHaveBeenCalled();
    expect(control.leer().error).toBeNull();
  });

  it("muestra el motivo si el servidor rechaza el audio", async () => {
    const { control, subir, seleccionar } = preparar();
    seleccionar.mockResolvedValue({ nombre: "a.txt", contenido: new ArrayBuffer(2) });
    subir.mockRejectedValue(new ErrorApi("audio-no-admitido", "El archivo no es un audio válido.", 415));
    await control.subir();
    expect(control.leer().error).toBe("El archivo no es un audio válido.");
    expect(control.leer().ocupado).toBeNull();
  });

  it("muestra el error local si el archivo seleccionado es demasiado grande", async () => {
    const { control, seleccionar } = preparar();
    seleccionar.mockRejectedValue(new ErrorApi("audio-demasiado-grande", "x"));
    await control.subir();
    expect(control.leer().error).toContain("50 MB");
  });

  it("ignora una segunda subida mientras hay una en curso", async () => {
    const { control, subir, seleccionar } = preparar();
    let terminar: (valor: Cancion) => void = () => undefined;
    seleccionar.mockResolvedValue({ nombre: "a.mp3", contenido: new ArrayBuffer(2) });
    subir.mockReturnValue(new Promise<Cancion>((resolver) => { terminar = resolver; }));
    const primera = control.subir();
    await Promise.resolve();
    await Promise.resolve();
    expect(control.leer().ocupado).toBe("subiendo");
    await control.subir();
    terminar(mar);
    await primera;
    expect(subir).toHaveBeenCalledTimes(1);
  });

  it("borrar la canción elegida la quita, detiene el fondo y actualiza la lista", async () => {
    const { control, usadas, repositorio } = preparar();
    await control.cargar();
    await control.elegir(lluvia);
    await control.borrar(lluvia);
    expect(control.leer().canciones).toEqual([mar]);
    expect(control.leer().elegida).toBeNull();
    expect(usadas.at(-1)).toBeNull();
    expect(await repositorio.obtenerEleccion("l1")).toBeNull();
  });

  it("borrar otra canción no toca la elegida", async () => {
    const { control, usadas } = preparar();
    await control.cargar();
    await control.elegir(lluvia);
    usadas.length = 0;
    await control.borrar(mar);
    expect(control.leer().elegida).toEqual(lluvia);
    expect(usadas).toEqual([]);
  });

  it("avisa a los observadores de cada cambio", async () => {
    const { control } = preparar();
    const cambios = vi.fn();
    const baja = control.suscribir(cambios);
    await control.cargar();
    expect(cambios).toHaveBeenCalled();
    baja();
    cambios.mockClear();
    await control.elegir(lluvia);
    expect(cambios).not.toHaveBeenCalled();
  });
});
