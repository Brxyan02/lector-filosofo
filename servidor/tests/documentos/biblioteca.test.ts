import { randomUUID } from "node:crypto";
import type { Libro } from "@lector/contratos";
import { expect, it, vi } from "vitest";
import { crearBiblioteca } from "../../src/documentos/aplicacion/biblioteca.ts";

it("permite reintentar el borrado cuando falla el acceso al disco", async () => {
  const id = randomUUID();
  const libro: Libro = { id, titulo: "Prueba", creado: "", estado: "listo", paginas: 1, motivoError: null };
  const buscar = vi.fn<(id: string) => Libro | undefined>().mockReturnValue(libro);
  const borrarArchivos = vi.fn<(id: string) => Promise<void>>()
    .mockRejectedValueOnce(new Error("Fallo de disco"))
    .mockResolvedValueOnce(undefined);
  const borrarLibro = vi.fn<(id: string) => boolean>().mockReturnValue(true);
  const biblioteca = crearBiblioteca({
    libros: {
      buscar,
      listar: () => [libro],
      generarId: randomUUID,
      guardarNuevo: vi.fn(),
      marcarListo: vi.fn(),
      marcarError: vi.fn(),
      borrar: borrarLibro,
    },
    archivos: {
      guardarOriginal: vi.fn(),
      leerOriginal: vi.fn(),
      guardarLineas: vi.fn(),
      generarPortada: vi.fn(),
      leerPortada: vi.fn(),
      borrar: borrarArchivos,
    },
    extraer: vi.fn(),
    procesarTexto: vi.fn(),
    cederTurno: vi.fn(),
  });
  await expect(biblioteca.borrar(id)).rejects.toThrow("Fallo de disco");
  expect(borrarLibro).not.toHaveBeenCalled();
  await expect(biblioteca.borrar(id)).resolves.toBe(true);
  expect(borrarLibro).toHaveBeenCalledExactlyOnceWith(id);
});
