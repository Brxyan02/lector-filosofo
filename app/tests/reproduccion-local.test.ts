import { describe, expect, it, vi } from "vitest";
import { crearRepositorioMemoria } from "../src/datos/memoria";
import { leerAudioGuardado, leerLibroParaReproducir } from "../src/datos/reproduccion-local";

const libro = { id: "l1", titulo: "Ensayo", estado: "listo" as const, paginas: 12, creado: "2026-01-01", motivoError: null };
const primero = { id: "c1", libroId: libro.id, titulo: "Inicio", orden: 0, incluido: true, motivoOmitido: null, parrafos: ["Inicio"] };
const segundo = { ...primero, id: "c2", titulo: "Desarrollo", orden: 1, parrafos: [] };
const tercero = { ...primero, id: "c3", orden: 2, incluido: false };
const audio = { bytes: 50, duracionTotal: 6, duracionesParrafos: [6] };

async function prepararBiblioteca() {
  const biblioteca = crearRepositorioMemoria();
  await biblioteca.guardarLibro(libro);
  await biblioteca.guardarCapitulo({ ...primero, estadoNarracion: null });
  await biblioteca.guardarCapitulo({ ...segundo, estadoNarracion: "terminado" });
  await biblioteca.guardarCapitulo({ ...tercero, estadoNarracion: null });
  return biblioteca;
}

describe("datos locales para reproducir", () => {
  it("completa el texto de un capítulo narrado y lo conserva para abrir sin red", async () => {
    const biblioteca = await prepararBiblioteca();
    const listarCapitulos = vi.fn().mockResolvedValue([
      { ...segundo, parrafos: ["<b>Texto plano</b>"] },
      { ...primero, id: "otro", libroId: "otro-libro" },
    ]);
    const lectura = await leerLibroParaReproducir(libro.id, biblioteca, { listarCapitulos });
    expect(lectura?.capituloInicial).toBe(segundo.id);
    expect(lectura?.capitulos.map((capitulo) => capitulo.id)).toEqual([primero.id, segundo.id]);
    expect(await biblioteca.obtenerCapitulo(segundo.id)).toMatchObject({ estadoNarracion: "terminado", parrafos: ["<b>Texto plano</b>"] });
    expect(await biblioteca.obtenerCapitulo("otro")).toBeNull();
    expect(await leerLibroParaReproducir(libro.id, biblioteca, null)).toEqual(lectura);
    expect(listarCapitulos).toHaveBeenCalledExactlyOnceWith(libro.id);
  });

  it("devuelve el avance aunque pertenezca a un capítulo excluido", async () => {
    const biblioteca = await prepararBiblioteca();
    await biblioteca.guardarAvance({ libroId: libro.id, capituloId: tercero.id, parrafo: 2, segundo: 17, fecha: new Date(0).toISOString() });
    expect(await leerLibroParaReproducir(libro.id, biblioteca, null)).toMatchObject({ capituloInicial: tercero.id, avance: { segundo: 17 } });
  });

  it("solo entrega el archivo de una narración guardada con duraciones", async () => {
    const biblioteca = await prepararBiblioteca();
    const narracion = { narracionId: "n1", capituloId: segundo.id, archivoLocal: "file:///dos.m4a", bytes: 50, audio };
    await biblioteca.guardarDescarga({ ...narracion, estado: "descargando" });
    expect(await leerAudioGuardado(biblioteca, segundo.id)).toBeNull();
    await biblioteca.guardarDescarga({ ...narracion, estado: "guardada" });
    expect(await leerAudioGuardado(biblioteca, segundo.id)).toEqual({ uri: narracion.archivoLocal, duracion: 6, duracionesParrafos: [6] });
  });
});
