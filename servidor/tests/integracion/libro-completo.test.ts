import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { libro, listaCapitulos } from "@lector/contratos";
import { describe, expect, it } from "vitest";
import { contextos } from "../../src/contextos.ts";
import type { Contexto } from "../../src/nucleo/index.ts";
import { crearServidor } from "../../src/servidor.ts";
import { pdfSintetico } from "../documentos/pdf-sintetico.ts";

const VERIFICACION: Contexto = {
  nombre: "prueba",
  crearVerificador: () => (credencial) => credencial === "valida",
  registrar(servidor) {
    servidor.get("/control", () => ({ ok: true }));
  },
};
const CABECERAS = { authorization: "Bearer valida" };

async function esperarEstado(servidor: ReturnType<typeof crearServidor>, id: string): Promise<string> {
  for (let intento = 0; intento < 100; intento += 1) {
    const respuesta = await servidor.inject({ method: "GET", url: `/libros/${id}`, headers: CABECERAS });
    const estado = libro.parse(respuesta.json()).estado;
    if (estado !== "procesando") return estado;
    await new Promise((resolver) => {
      setTimeout(resolver, 50);
    });
  }
  throw new Error("El libro no terminó de procesarse");
}

describe("recorrido de un libro por el servidor", () => {
  it("sube un PDF, lo limpia en capítulos y deja elegir qué narrar", async () => {
    const datos = mkdtempSync(join(tmpdir(), "integracion-"));
    const servidor = crearServidor({
      configuracion: { datos, puerto: 3000 },
      contextos: [VERIFICACION, ...contextos.filter((contexto) => contexto.nombre !== "vinculacion")],
    });
    const subida = await servidor.inject({
      method: "POST",
      url: "/libros",
      headers: { ...CABECERAS, "content-type": "application/pdf", "x-nombre-archivo": "Prueba.pdf" },
      payload: pdfSintetico({ paginas: 3 }),
    });
    expect(subida.statusCode).toBe(202);
    const subido = libro.parse(subida.json());
    expect(await esperarEstado(servidor, subido.id)).toBe("por-revisar");

    const capitulos = listaCapitulos.parse(
      (await servidor.inject({ method: "GET", url: `/libros/${subido.id}/capitulos`, headers: CABECERAS })).json(),
    );
    expect(capitulos.length).toBeGreaterThan(0);
    expect(capitulos.some((capitulo) => capitulo.parrafos.length > 0)).toBe(true);

    const primero = capitulos[0];
    expect(primero).toBeDefined();
    const cambio = await servidor.inject({
      method: "PATCH",
      url: `/capitulos/${primero?.id ?? ""}`,
      headers: CABECERAS,
      payload: { incluido: false },
    });
    expect(cambio.statusCode).toBe(204);

    const borrado = await servidor.inject({ method: "DELETE", url: `/libros/${subido.id}`, headers: CABECERAS });
    expect(borrado.statusCode).toBe(204);
    await servidor.close();
  });
});
