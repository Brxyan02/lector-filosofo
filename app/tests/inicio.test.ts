import type { Libro } from "@lector/contratos";
import { describe, expect, it } from "vitest";
import { crearRepositorioInicioMemoria } from "../src/datos/inicio-memoria";
import { crearRepositorioMemoria } from "../src/datos/memoria";
import { accionAlTocar, construirFilasInicio, etiquetaProgreso, porcentajeProgreso, type LibroInicio } from "../src/dominio/inicio";

function libro(id: string, creado: string, extra: Partial<Libro> = {}): Libro {
  return { id, titulo: `Libro ${id}`, estado: "listo", motivoError: null, paginas: 10, creado, ...extra };
}

function item(valor: Libro, extra: Partial<LibroInicio> = {}): LibroInicio {
  return { libro: valor, favorito: false, ultimaEscucha: null, progreso: 0, terminado: false, ...extra };
}

async function preparar() {
  const biblioteca = crearRepositorioMemoria();
  let instante = 0;
  const reloj = () => new Date(Date.UTC(2026, 0, 1, 0, 0, instante++));
  const inicio = crearRepositorioInicioMemoria(() => biblioteca.listarLibros(), reloj);
  for (const [indice, id] of ["a", "b", "c"].entries()) await biblioteca.guardarLibro(libro(id, `2026-01-0${(indice + 1).toString()}`));
  return { biblioteca, inicio };
}

describe("filas de inicio", () => {
  it("separa escuchando, favoritos y todos, y agrupa la cuadrícula de dos en dos", () => {
    const a = item(libro("a", "2026-01-01"), { ultimaEscucha: "2026-02-01T00:00:00.000Z", progreso: 0.4 });
    const b = item(libro("b", "2026-01-02"), { favorito: true, ultimaEscucha: "2026-03-01T00:00:00.000Z", progreso: 0.1 });
    const c = item(libro("c", "2026-01-03"), { ultimaEscucha: "2026-04-01T00:00:00.000Z", progreso: 1, terminado: true });
    const filas = construirFilasInicio([a, b, c]);
    expect(filas.map((fila) => fila.clave)).toEqual([
      "seccion-escuchando", "escuchando-b", "escuchando-a",
      "seccion-favoritos", "favoritos-b",
      "seccion-todos", "todos-c", "todos-a",
    ]);
    const todos = filas.find((fila) => fila.clave === "todos-c");
    expect(todos?.tipo === "par" && todos.items[1]?.libro.id).toBe("b");
  });

  it("omite las secciones vacías y no repite claves cuando un libro está en varias secciones", () => {
    expect(construirFilasInicio([])).toEqual([]);
    const unico = item(libro("a", "2026-01-01"), { favorito: true, ultimaEscucha: "2026-02-01T00:00:00.000Z", progreso: 0.5 });
    const claves = construirFilasInicio([unico]).map((fila) => fila.clave);
    expect(new Set(claves).size).toBe(claves.length);
  });

  it("no considera en escucha un libro procesando o con error", () => {
    const procesando = item(libro("a", "2026-01-01", { estado: "procesando" }), { ultimaEscucha: "2026-02-01T00:00:00.000Z" });
    expect(construirFilasInicio([procesando]).map((fila) => fila.tipo)).toEqual(["seccion", "par"]);
  });

  it("avisa al tocar un libro que no está listo", () => {
    expect(accionAlTocar(libro("a", "2026-01-01"))).toEqual({ tipo: "abrir" });
    expect(accionAlTocar(libro("a", "2026-01-01", { estado: "procesando" })).tipo).toBe("aviso");
    const rechazado = accionAlTocar(libro("a", "2026-01-01", { estado: "con-error", motivoError: "El PDF está cifrado" }));
    expect(rechazado.tipo === "aviso" && rechazado.mensaje).toMatch(/protegido/);
    expect(porcentajeProgreso(0.456)).toBe(46);
    expect(porcentajeProgreso(3)).toBe(100);
  });
});

describe("repositorio de inicio", () => {
  it("conserva favoritos y ordena la escucha por la última vez", async () => {
    const { inicio } = await preparar();
    await inicio.marcarFavorito("a", true);
    await inicio.registrarEscucha("a", 0.3);
    await inicio.registrarEscucha("b", 0.5);
    const filas = construirFilasInicio(await inicio.listarInicio());
    expect(filas.filter((fila) => fila.tipo === "escuchando").map((fila) => fila.clave)).toEqual(["escuchando-b", "escuchando-a"]);
    expect(filas.some((fila) => fila.clave === "favoritos-a")).toBe(true);
    await inicio.marcarFavorito("a", false);
    expect((await inicio.listarInicio()).find((valor) => valor.libro.id === "a")?.favorito).toBe(false);
  });

  it("marca un libro terminado y lo saca de la escucha, y vuelve a escucharlo si se reinicia", async () => {
    const { inicio } = await preparar();
    await inicio.registrarEscucha("a", 0.9);
    await inicio.marcarLibroTerminado("a");
    await inicio.registrarEscucha("a", 1);
    expect(await inicio.obtenerEstadisticas()).toMatchObject({ librosTerminados: 1, librosEnEscucha: 0 });
    await inicio.registrarEscucha("a", 0.05);
    expect(await inicio.obtenerEstadisticas()).toMatchObject({ librosTerminados: 0, librosEnEscucha: 1 });
  });

  it("rechaza libros inexistentes y suma el tiempo escuchado", async () => {
    const { inicio } = await preparar();
    await expect(inicio.marcarFavorito("no-existe", true)).rejects.toThrow();
    await inicio.registrarTiempoEscuchado(90);
    await inicio.registrarTiempoEscuchado(30.5);
    await expect(inicio.registrarTiempoEscuchado(-1)).rejects.toThrow();
    expect((await inicio.obtenerEstadisticas()).segundosEscuchados).toBe(120.5);
  });

  it("guarda nombre y foto del perfil y valida el nombre", async () => {
    const { inicio } = await preparar();
    expect(await inicio.obtenerPerfil()).toEqual({ nombre: "Lector", foto: null });
    await inicio.guardarNombre("  Ana 'María'; DROP TABLE libros;--  ");
    await inicio.guardarFoto("file:///perfil/foto.jpg");
    expect(await inicio.obtenerPerfil()).toEqual({ nombre: "Ana 'María'; DROP TABLE libros;--", foto: "file:///perfil/foto.jpg" });
    await expect(inicio.guardarNombre("   ")).rejects.toThrow();
    await expect(inicio.guardarNombre("x".repeat(41))).rejects.toThrow();
  });
});

describe("etiquetaProgreso", () => {
  it("muestra Nuevo si nunca se ha escuchado", () => {
    expect(etiquetaProgreso(0, false)).toBe("Nuevo");
  });

  it("muestra el porcentaje redondeado si se ha escuchado", () => {
    expect(etiquetaProgreso(0.374, true)).toBe("37 %");
    expect(etiquetaProgreso(1, true)).toBe("100 %");
  });

  it("limita valores fuera de rango", () => {
    expect(etiquetaProgreso(2, true)).toBe("100 %");
    expect(etiquetaProgreso(-1, true)).toBe("0 %");
  });
});
