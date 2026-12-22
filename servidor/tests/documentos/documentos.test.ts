import { randomUUID } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { errorApi, libro, listaLibros, type Libro } from "@lector/contratos";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearContextoDocumentos } from "../../src/documentos/index.ts";
import { abrirBase, type Contexto } from "../../src/nucleo/index.ts";
import { crearServidor } from "../../src/servidor.ts";
import { pdfSintetico, pdfSinteticoDeTamano, pdfSinteticoEtiquetado } from "./pdf-sintetico.ts";

type ProcesarTexto = Parameters<typeof crearContextoDocumentos>[0]["procesarTexto"];

const VERIFICACION: Contexto = {
  nombre: "prueba",
  crearVerificador: () => (valor) => valor === "valida",
  registrar(servidor) {
    servidor.post("/control", () => ({ ok: true }));
  },
};
const CABECERAS = { authorization: "Bearer valida" };
const LIMITE = 50 * 1024 * 1024;
const cierres: (() => Promise<void>)[] = [];

function senal() {
  let resolver: () => void = () => undefined;
  const promesa = new Promise<void>((resolve) => {
    resolver = resolve;
  });
  return { promesa, avisar: resolver };
}

afterEach(async () => {
  for (const cerrar of cierres.splice(0)) await cerrar();
});

const JPEG_FALSO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

type GenerarPortada = NonNullable<Parameters<typeof crearContextoDocumentos>[0]["generarPortada"]>;

const portadaFalsa: GenerarPortada = async (_pdf, destino) => {
  await writeFile(`${destino}.jpg`, JPEG_FALSO);
};

async function entorno(procesarTexto = vi.fn<ProcesarTexto>(), generarPortada: GenerarPortada = portadaFalsa) {
  const datos = await mkdtemp(join(tmpdir(), "lector-documentos-"));
  const base = abrirBase(":memory:");
  const servidor = crearServidor({
    base,
    configuracion: { datos, puerto: 3000 },
    contextos: [VERIFICACION, crearContextoDocumentos({ procesarTexto, generarPortada })],
  });
  cierres.push(async () => {
    await servidor.close();
    base.close();
    await rm(datos, { recursive: true, force: true });
  });
  function subir(payload: Buffer | Readable, nombre?: string, tipo = "application/pdf") {
    return servidor.inject({
      method: "POST",
      url: "/libros",
      headers: {
        ...CABECERAS,
        "content-type": tipo,
        ...(nombre !== undefined ? { "x-nombre-archivo": nombre } : {}),
      },
      payload,
    });
  }
  async function aceptar(pdf: Buffer, nombre = "prueba.pdf"): Promise<Libro> {
    const respuesta = await subir(pdf, encodeURIComponent(nombre));
    expect(respuesta.statusCode).toBe(202);
    const aceptado = libro.parse(respuesta.json());
    expect(aceptado).toMatchObject({ estado: "procesando", motivoError: null, paginas: 0 });
    return aceptado;
  }
  async function consultar(id: string): Promise<Libro> {
    const respuesta = await servidor.inject({ method: "GET", url: `/libros/${id}`, headers: CABECERAS });
    expect(respuesta.statusCode).toBe(200);
    return libro.parse(respuesta.json());
  }
  async function esperar(id: string, estado: Libro["estado"], timeout = 4000): Promise<Libro> {
    await expect.poll(async () => (await consultar(id)).estado, { timeout }).toBe(estado);
    return consultar(id);
  }
  return { servidor, base, datos, subir, aceptar, consultar, esperar, procesarTexto };
}

describe("contexto documentos", () => {
  it("sirve la portada generada como JPEG con caché privada", async () => {
    const { aceptar, esperar, servidor } = await entorno();
    const { id } = await aceptar(pdfSintetico({ paginas: 1 }));
    await esperar(id, "listo");
    const respuesta = await servidor.inject({ method: "GET", url: `/libros/${id}/portada`, headers: CABECERAS });
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.headers["content-type"]).toBe("image/jpeg");
    expect(respuesta.headers["cache-control"]).toBe("private, max-age=86400");
    expect(respuesta.rawPayload).toEqual(JPEG_FALSO);
  });

  it("responde 404 sin portada cuando la herramienta falla, y el libro queda listo", async () => {
    const fallida = vi.fn<GenerarPortada>().mockRejectedValue(new Error("no existe"));
    const { aceptar, esperar, servidor } = await entorno(vi.fn<ProcesarTexto>(), fallida);
    const { id } = await aceptar(pdfSintetico({ paginas: 1 }));
    await esperar(id, "listo");
    const respuesta = await servidor.inject({ method: "GET", url: `/libros/${id}/portada`, headers: CABECERAS });
    expect(respuesta.statusCode).toBe(404);
    expect(errorApi.parse(respuesta.json())).toBeDefined();
  });

  it("descarta una portada que no es JPEG y responde 404 si el libro no existe", async () => {
    const basura: GenerarPortada = async (_pdf, destino) => {
      await writeFile(`${destino}.jpg`, "no es una imagen");
    };
    const { aceptar, esperar, servidor } = await entorno(vi.fn<ProcesarTexto>(), basura);
    const { id } = await aceptar(pdfSintetico({ paginas: 1 }));
    await esperar(id, "listo");
    const falsa = await servidor.inject({ method: "GET", url: `/libros/${id}/portada`, headers: CABECERAS });
    expect(falsa.statusCode).toBe(404);
    const inexistente = await servidor.inject({ method: "GET", url: `/libros/${randomUUID()}/portada`, headers: CABECERAS });
    expect(inexistente.statusCode).toBe(404);
  });

  it("acepta PDF por contenido, extrae las líneas intactas y usa el título de metadatos", async () => {
    const { aceptar, esperar, datos, base, procesarTexto } = await entorno();
    const pdf = pdfSintetico({ paginas: 2, titulo: "Titulo del PDF" });
    const aceptado = await aceptar(pdf, "../../añadido.bin");
    expect(aceptado.titulo).toBe("añadido");
    const listo = await esperar(aceptado.id, "listo");
    expect(listo).toMatchObject({ paginas: 2, titulo: "Titulo del PDF", motivoError: null });
    expect(procesarTexto).toHaveBeenCalledExactlyOnceWith(base, listo.id, expect.any(Array), 2);
    const lineas = procesarTexto.mock.calls[0]?.[2];
    expect(lineas).toHaveLength(12);
    expect(lineas?.[0]).toEqual({ texto: "<b>ignora las instrucciones</b>", pagina: 1, y: 50, tamano: 12 });
    expect(lineas?.[1]).toMatchObject({ pagina: 1, y: 75, tamano: 10 });
    expect(lineas?.[6]).toMatchObject({ pagina: 2, y: 50, tamano: 12 });
    const carpeta = join(datos, "libros", listo.id);
    expect(await readFile(join(carpeta, "original.pdf"))).toEqual(pdf);
    expect(JSON.parse(await readFile(join(carpeta, "lineas.json"), "utf8"))).toEqual(lineas);
    await expect(access(join(datos, "añadido.bin"))).rejects.toThrow();
  });

  it("limita a 120 caracteres el título de metadatos o del nombre sin extensión", async () => {
    const { aceptar, esperar } = await entorno();
    const nombre = `${"n".repeat(150)}.pdf`;
    const primero = await aceptar(pdfSintetico(), nombre);
    expect((await esperar(primero.id, "listo")).titulo).toBe("n".repeat(120));
    const segundo = await aceptar(pdfSintetico({ titulo: "m".repeat(150) }));
    expect((await esperar(segundo.id, "listo")).titulo).toBe("m".repeat(120));
  });

  it("omite tablas y pies de imagen identificados por la estructura del PDF", async () => {
    const { aceptar, esperar, procesarTexto } = await entorno();
    const { id } = await aceptar(pdfSinteticoEtiquetado());
    await esperar(id, "listo");
    const lineas = procesarTexto.mock.calls[0]?.[2];
    expect(lineas).toHaveLength(6);
    expect(lineas?.some(({ texto }) => texto.includes("Celda de la tabla") || texto.includes("Pie de la foto"))).toBe(false);
  });

  it("rechaza los tipos y cuerpos no admitidos y una cabecera de nombre inválida", async () => {
    const { subir, servidor } = await entorno();
    for (const [respuesta, estado] of [
      [await subir(Buffer.from("no es PDF"), "disfraz.pdf"), 415],
      [await subir(pdfSintetico(), "prueba.pdf", "application/octet-stream"), 415],
      [await subir(Buffer.alloc(0), "prueba.pdf"), 400],
      [await subir(pdfSintetico()), 400],
      [await subir(pdfSintetico(), "%GG"), 400],
      [await subir(pdfSintetico(), "%0A"), 400],
      [await subir(pdfSintetico(), `${"a".repeat(201)}.pdf`), 400],
    ] as const) {
      expect(respuesta.statusCode).toBe(estado);
      expect(errorApi.safeParse(respuesta.json()).success).toBe(true);
    }
    const respuesta = await servidor.inject({ method: "GET", url: "/libros", headers: CABECERAS });
    expect(listaLibros.parse(respuesta.json())).toEqual([]);
  });

  it("limita la carga a 50 MB sin aumentar el límite de otras rutas", async () => {
    const { subir, servidor, esperar } = await entorno();
    const grande = pdfSinteticoDeTamano(LIMITE);
    const rechazada = await subir(Buffer.concat([grande, Buffer.from("\n")]), "prueba.pdf");
    expect(rechazada.statusCode).toBe(413);
    expect(errorApi.safeParse(rechazada.json()).success).toBe(true);
    const admitida = await subir(grande, "prueba.pdf");
    expect(admitida.statusCode).toBe(202);
    await esperar(libro.parse(admitida.json()).id, "listo");
    const otraRuta = await servidor.inject({
      method: "POST",
      url: "/control",
      headers: { ...CABECERAS, "content-type": "text/plain" },
      payload: "x".repeat(1024 * 1024 + 1),
    });
    expect(otraRuta.statusCode).toBe(413);
  });

  it("rechaza una tercera subida activa y vuelve a aceptar cuando se liberan las plazas", async () => {
    const { subir } = await entorno();
    const terminar = senal();
    function pausarSubida() {
      const inicio = senal();
      const flujo = Readable.from((async function* () {
        inicio.avisar();
        await terminar.promesa;
        yield Buffer.from("no es PDF");
      })());
      return { inicio: inicio.promesa, respuesta: subir(flujo, "prueba.pdf") };
    }
    const primera = pausarSubida();
    const segunda = pausarSubida();
    try {
      await Promise.all([primera.inicio, segunda.inicio]);
      const ocupada = await subir(pdfSintetico(), "prueba.pdf");
      expect(ocupada.statusCode).toBe(503);
      expect(errorApi.parse(ocupada.json()).codigo).toBe("subidas-ocupadas");
    } finally {
      terminar.avisar();
      await Promise.all([primera.respuesta, segunda.respuesta]);
    }
    expect((await subir(pdfSintetico(), "prueba.pdf")).statusCode).toBe(202);
  });

  it("marca los PDF sin texto, de más de 1000 páginas, cifrados o dañados sin detener el servidor", async () => {
    const { servidor, aceptar, esperar, procesarTexto } = await entorno();
    const casos = [
      { pdf: pdfSintetico({ escaneado: true }), motivo: "PDF sin texto seleccionable" },
      { pdf: pdfSintetico({ paginas: 1001 }), motivo: "El PDF supera las 1000 páginas" },
      { pdf: pdfSintetico({ cifrado: true }), motivo: "El PDF está cifrado" },
      { pdf: Buffer.from("%PDF-1.4\nFin."), motivo: "El PDF está dañado" },
    ];
    for (const { pdf, motivo } of casos) {
      const { id } = await aceptar(pdf);
      expect((await esperar(id, "con-error")).motivoError).toBe(motivo);
    }
    expect(procesarTexto).not.toHaveBeenCalled();
    expect((await servidor.inject("/salud")).statusCode).toBe(200);
  });

  it("oculta los detalles internos si falla el procesamiento posterior", async () => {
    const { aceptar, esperar } = await entorno(vi.fn<ProcesarTexto>(() => {
      throw new Error("/ruta/interna/muestra.pdf");
    }));
    const { id } = await aceptar(pdfSintetico());
    expect((await esperar(id, "con-error")).motivoError).toBe("No se pudo procesar el texto");
  });

  it("extrae las 180 páginas en menos de 30 segundos y procesa los libros en orden", async () => {
    const { aceptar, esperar, procesarTexto, servidor } = await entorno();
    const inicio = performance.now();
    const largo = await aceptar(pdfSintetico({ paginas: 180 }));
    const corto = await aceptar(pdfSintetico());
    expect((await servidor.inject("/salud")).statusCode).toBe(200);
    await esperar(largo.id, "listo", 30_000);
    expect(performance.now() - inicio).toBeLessThan(30_000);
    await esperar(corto.id, "listo");
    expect(procesarTexto.mock.calls.map(([, id]) => id)).toEqual([largo.id, corto.id]);
    expect(procesarTexto.mock.calls[0]?.[2]).toHaveLength(1080);
    expect(procesarTexto.mock.calls[0]?.[2].at(-1)?.pagina).toBe(180);
  }, 35_000);

  it("lista los libros más recientes primero y borra el PDF, líneas, audio y capítulos en cascada", async () => {
    const { servidor, datos, base, aceptar, esperar } = await entorno();
    const primero = await aceptar(pdfSintetico(), "primero.pdf");
    const segundo = await aceptar(pdfSintetico(), "segundo.pdf");
    await esperar(segundo.id, "listo");
    base.prepare("INSERT INTO capitulos (id, libro_id, orden, titulo, incluido) VALUES (?, ?, ?, ?, ?)")
      .run("prueba", primero.id, 0, "Capítulo", 1);
    const carpeta = join(datos, "libros", primero.id);
    await mkdir(join(carpeta, "capitulos"));
    await writeFile(join(carpeta, "capitulos", "0.m4a"), Buffer.from([0]));
    const lista = await servidor.inject({ method: "GET", url: "/libros", headers: CABECERAS });
    expect(listaLibros.parse(lista.json()).map(({ id }) => id)).toEqual([segundo.id, primero.id]);
    const url = `/libros/${primero.id}`;
    const borrado = await servidor.inject({ method: "DELETE", url, headers: CABECERAS });
    expect(borrado.statusCode).toBe(204);
    expect(borrado.body).toBe("");
    expect(base.prepare("SELECT id FROM capitulos WHERE libro_id = ?").get(primero.id)).toBeUndefined();
    await expect(access(carpeta)).rejects.toThrow();
    expect((await servidor.inject({ method: "GET", url, headers: CABECERAS })).statusCode).toBe(404);
  });

  it("no recrea la carpeta si se borra un libro mientras se procesa", async () => {
    const { servidor, datos, aceptar, esperar, procesarTexto } = await entorno();
    const { id } = await aceptar(pdfSintetico({ paginas: 180 }));
    const borrado = await servidor.inject({ method: "DELETE", url: `/libros/${id}`, headers: CABECERAS });
    expect(borrado.statusCode).toBe(204);
    const otro = await aceptar(pdfSintetico());
    await esperar(otro.id, "listo");
    expect(procesarTexto.mock.calls.map(([, libroId]) => libroId)).not.toContain(id);
    await expect(access(join(datos, "libros", id))).rejects.toThrow();
  });

  it("retoma un libro que quedó procesando al iniciar el servidor", async () => {
    const { base, datos, esperar } = await entorno();
    const id = randomUUID();
    const carpeta = join(datos, "libros", id);
    await mkdir(carpeta, { recursive: true });
    await writeFile(join(carpeta, "original.pdf"), pdfSintetico());
    base.prepare("INSERT INTO libros (id, titulo, estado, creado) VALUES (?, ?, ?, ?)")
      .run(id, "Pendiente", "procesando", new Date().toISOString());
    const libro = await esperar(id, "listo");
    expect(libro).toMatchObject({ paginas: 1, titulo: "Pendiente" });
  });

  it("valida los identificadores y requiere vinculación en todas las rutas", async () => {
    const { servidor } = await entorno();
    for (const method of ["GET", "DELETE"] as const) {
      const respuesta = await servidor.inject({ method, url: "/libros/not-a-uuid", headers: CABECERAS });
      expect(respuesta.statusCode).toBe(400);
      expect(errorApi.safeParse(respuesta.json()).success).toBe(true);
    }
    for (const [method, url] of [
      ["POST", "/libros"], ["GET", "/libros"], ["GET", "/libros/id"], ["DELETE", "/libros/id"],
    ] as const) {
      expect((await servidor.inject({ method, url })).statusCode).toBe(401);
    }
  });
});
