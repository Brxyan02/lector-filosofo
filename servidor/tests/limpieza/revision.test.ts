import { listaCapitulos } from "@lector/contratos";
import { describe, expect, it } from "vitest";
import { contextoLimpieza, procesarLibro } from "../../src/limpieza/index.ts";
import { abrirBase, type Contexto } from "../../src/nucleo/index.ts";
import { crearServidor } from "../../src/servidor.ts";

const verificadorDePrueba: Contexto = {
  nombre: "prueba",
  crearVerificador: () => (credencial) => credencial === "valida",
  registrar: () => undefined,
};
const headers = { authorization: "Bearer valida" };
const url = "/libros/libro-de-prueba/capitulos";
const lineas = [
  { texto: "Prólogo", y: 60, pagina: 1, tamano: 16 },
  { texto: "Historia imaginada.", y: 90, pagina: 1, tamano: 12 },
  { texto: "Capítulo 1", y: 130, pagina: 1, tamano: 16 },
  { texto: "La puerta ya estaba cerrada.", y: 150, pagina: 1, tamano: 12 },
  { texto: "La ventana permanecía abierta.", y: 182, pagina: 1, tamano: 12 },
];

function escenario(contextos: readonly Contexto[] = [], datos?: string) {
  const base = abrirBase(":memory:");
  const configuracion = datos === undefined ? {} : { configuracion: { datos, puerto: 3000 } };
  const servidor = crearServidor({ base, contextos: [verificadorDePrueba, contextoLimpieza, ...contextos], ...configuracion });
  base.prepare("INSERT INTO libros (id, titulo, estado, creado) VALUES (?, ?, ?, ?)")
    .run("libro-de-prueba", "Libro de prueba", "procesando", "2026-12-22");
  return { base, servidor };
}

describe("revisión del texto limpio", () => {
  it("persiste el texto en orden y permite incluir o excluir capítulos", async () => {
    const { base, servidor } = escenario();
    try {
      procesarLibro(base, "libro-de-prueba", lineas, 1);
      const respuesta = await servidor.inject({ method: "GET", url, headers });
      expect(respuesta.statusCode).toBe(200);
      const capitulos = listaCapitulos.parse(respuesta.json());
      const [prologo, principal] = capitulos;
      expect(prologo).toMatchObject({ titulo: "Prólogo", incluido: false, parrafos: ["Historia imaginada."] });
      expect(principal).toMatchObject({
        titulo: "Capítulo 1",
        incluido: true,
        parrafos: ["La puerta ya estaba cerrada.", "La ventana permanecía abierta."],
      });
      expect(prologo?.orden).toBeLessThan(principal?.orden ?? 0);
      for (const capitulo of capitulos) {
        const cambio = await servidor.inject({
          method: "PATCH", url: `/capitulos/${capitulo.id}`, headers, payload: { incluido: !capitulo.incluido },
        });
        expect(cambio.statusCode).toBe(204);
      }
      const revisado = await servidor.inject({ method: "GET", url, headers });
      expect(listaCapitulos.parse(revisado.json()).filter((capitulo) => capitulo.incluido)
        .map((capitulo) => capitulo.titulo)).toEqual(["Prólogo"]);
      expect(base.prepare("SELECT titulo FROM capitulos WHERE libro_id = ? AND incluido = ?")
        .all("libro-de-prueba", 1)).toEqual([{ titulo: "Prólogo" }]);
    } finally {
      await servidor.close();
      base.close();
    }
  });

  it("revierte capítulos y párrafos si falla una escritura posterior", async () => {
    const { base, servidor } = escenario();
    try {
      base.exec(`CREATE TRIGGER impedir_parrafo BEFORE INSERT ON parrafos
        WHEN NEW.texto = 'La puerta ya estaba cerrada.'
        BEGIN SELECT RAISE(ABORT, 'Fallo simulado'); END`);
      expect(() => { procesarLibro(base, "libro-de-prueba", lineas, 1); }).toThrow("Fallo simulado");
      expect(base.prepare("SELECT id FROM capitulos").all()).toEqual([]);
      expect(base.prepare("SELECT id FROM parrafos").all()).toEqual([]);
    } finally {
      await servidor.close();
      base.close();
    }
  });

  it("protege las rutas y valida el cuerpo de la actualización", async () => {
    const { base, servidor } = escenario();
    try {
      expect((await servidor.inject({ method: "GET", url })).statusCode).toBe(401);
      for (const [cabeceras, incluido, estado] of [
        [{}, true, 401],
        [headers, "sí", 400],
        [headers, true, 404],
      ] as const) {
        const respuesta = await servidor.inject({
          method: "PATCH", url: "/capitulos/inexistente", headers: cabeceras, payload: { incluido },
        });
        expect(respuesta.statusCode).toBe(estado);
      }
    } finally {
      await servidor.close();
      base.close();
    }
  });
});
