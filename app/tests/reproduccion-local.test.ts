import { describe, expect, it, vi } from "vitest";
import { crearRepositorioMemoria } from "../src/datos/memoria";
import { leerLibroParaReproducir } from "../src/datos/reproduccion-local";
import { planDeEjemplo } from "./plan-ejemplo";

const libro = { id: "l1", titulo: "Ensayo", estado: "listo" as const, paginas: 12, creado: "2026-01-01", motivoError: null };
const capitulo = (id: string, orden: number, parrafos: string[]) => ({
  id, libroId: libro.id, titulo: id, orden, incluido: true, motivoOmitido: null, parrafos,
});

async function preparar() {
  const biblioteca = crearRepositorioMemoria();
  await biblioteca.guardarLibro(libro);
  await biblioteca.guardarCapitulo({ ...capitulo("c1", 0, ["Uno"]), estadoNarracion: null });
  await biblioteca.guardarCapitulo({ ...capitulo("c2", 1, []), estadoNarracion: null });
  return biblioteca;
}

describe("datos locales para reproducir", () => {
  it("trae el plan, completa el texto que falta y los conserva para abrir sin red", async () => {
    const biblioteca = await preparar();
    const planLectura = vi.fn().mockResolvedValue(planDeEjemplo());
    const listarCapitulos = vi.fn().mockResolvedValue([
      capitulo("c2", 1, ["<b>Texto plano</b>"]), capitulo("c3", 2, ["Tres"]), { ...capitulo("x", 0, ["Otro"]), libroId: "otro" },
    ]);
    const lectura = await leerLibroParaReproducir(libro.id, biblioteca, { planLectura, listarCapitulos });
    expect(lectura?.partes.map(({ id, parrafos }) => [id, parrafos])).toEqual([["c1", ["Uno"]], ["c2", ["<b>Texto plano</b>"]], ["c3", ["Tres"]]]);
    expect(await biblioteca.obtenerCapitulo("x")).toBeNull();
    const sinRed = await leerLibroParaReproducir(libro.id, biblioteca, null);
    expect(sinRed?.plan).toEqual(planDeEjemplo());
    expect(sinRed?.partes).toEqual(lectura?.partes);
  });

  it("usa el plan guardado si el servidor no responde y devuelve plan nulo si nunca hubo", async () => {
    const biblioteca = await preparar();
    const fallo = { planLectura: vi.fn().mockRejectedValue(new Error("sin red")), listarCapitulos: vi.fn().mockResolvedValue([]) };
    expect((await leerLibroParaReproducir(libro.id, biblioteca, fallo))?.plan).toBeNull();
    await biblioteca.guardarPlan(planDeEjemplo());
    expect((await leerLibroParaReproducir(libro.id, biblioteca, fallo))?.plan).toEqual(planDeEjemplo());
    expect(await leerLibroParaReproducir("nada", biblioteca, null)).toBeNull();
  });
});
