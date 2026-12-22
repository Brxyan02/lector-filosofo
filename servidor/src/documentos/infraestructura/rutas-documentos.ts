import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { ErrorDeNegocio } from "../../nucleo/index.ts";
import type { crearBiblioteca } from "../aplicacion/biblioteca.ts";
import { MAXIMO_BYTES_PDF } from "../dominio/documento.ts";

const TIPO_PDF = "application/pdf";
const FIRMA_PDF = Buffer.from("%PDF-", "ascii");
const MAXIMO_SUBIDAS_ACTIVAS = 2;
const MAXIMO_TRABAJOS = 8;
const MAXIMO_TIEMPO_SUBIDA_MS = 120_000;
const cuerpoPdf = z.instanceof(Buffer);
const cabeceraNombre = z.string().min(1).max(200);
const nombreDecodificado = cabeceraNombre.trim().min(1).refine((nombre) => !/\p{Cc}/u.test(nombre));
const parametrosLibro = z.object({ id: z.uuid() });
const errorParser = z.object({ code: z.literal("FST_ERR_CTP_BODY_TOO_LARGE") });

function nombreArchivo(cabecera: unknown): string {
  const codificado = cabeceraNombre.parse(cabecera);
  try {
    return nombreDecodificado.parse(decodeURIComponent(codificado));
  } catch {
    throw new ErrorDeNegocio(400, "nombre-invalido", "El nombre del archivo no es válido");
  }
}

function tipoIncorrecto(): ErrorDeNegocio {
  return new ErrorDeNegocio(415, "tipo-no-admitido", "Solo se admiten archivos PDF");
}

function libroNoEncontrado(): ErrorDeNegocio {
  return new ErrorDeNegocio(404, "no-encontrado", "Libro no encontrado");
}

export function registrarRutasDocumentos(servidor: FastifyInstance, biblioteca: ReturnType<typeof crearBiblioteca>): void {
  servidor.get("/libros", biblioteca.listar);
  servidor.get("/libros/:id", (peticion) => {
    const { id } = parametrosLibro.parse(peticion.params);
    const libro = biblioteca.buscar(id);
    if (libro === undefined) throw libroNoEncontrado();
    return libro;
  });
  servidor.get("/libros/:id/portada", async (peticion, respuesta) => {
    const { id } = parametrosLibro.parse(peticion.params);
    const imagen = biblioteca.buscar(id) === undefined ? undefined : await biblioteca.leerPortada(id);
    if (imagen === undefined) throw new ErrorDeNegocio(404, "no-encontrado", "Portada no encontrada");
    return respuesta.header("content-type", "image/jpeg").header("cache-control", "private, max-age=86400").send(imagen);
  });
  servidor.delete("/libros/:id", async (peticion, respuesta) => {
    const { id } = parametrosLibro.parse(peticion.params);
    if (!await biblioteca.borrar(id)) throw libroNoEncontrado();
    return respuesta.code(204).send();
  });

  void servidor.register((subida, _opciones, listo) => {
    const subidasActivas = new Map<FastifyRequest, { nombre: string; alarma: ReturnType<typeof setTimeout> }>();
    function liberarSubida(peticion: FastifyRequest, continuar: () => void): void {
      clearTimeout(subidasActivas.get(peticion)?.alarma);
      subidasActivas.delete(peticion);
      continuar();
    }
    subida.addHook("onResponse", (peticion, _respuesta, continuar) => {
      liberarSubida(peticion, continuar);
    });
    subida.addHook("onTimeout", (peticion, _respuesta, continuar) => {
      liberarSubida(peticion, continuar);
    });
    subida.addHook("onRequestAbort", liberarSubida);
    subida.addContentTypeParser(TIPO_PDF, { parseAs: "buffer", bodyLimit: MAXIMO_BYTES_PDF }, (_peticion, cuerpo, fin) => {
      fin(null, cuerpo);
    });
    subida.setErrorHandler((error) => {
      if (errorParser.safeParse(error).success) {
        throw new ErrorDeNegocio(413, "pdf-demasiado-grande", "El PDF supera los 50 MB");
      }
      throw error;
    });
    subida.post("/libros", {
      bodyLimit: MAXIMO_BYTES_PDF,
      onRequest: (peticion, _respuesta, continuar) => {
        const tipo = peticion.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
        if (tipo !== TIPO_PDF) throw tipoIncorrecto();
        if (subidasActivas.size >= MAXIMO_SUBIDAS_ACTIVAS ||
          subidasActivas.size + biblioteca.pendientes() >= MAXIMO_TRABAJOS) {
          throw new ErrorDeNegocio(503, "subidas-ocupadas", "Hay demasiados documentos en proceso");
        }
        const nombre = nombreArchivo(peticion.headers["x-nombre-archivo"]);
        const alarma = setTimeout(() => {
          peticion.raw.destroy();
        }, MAXIMO_TIEMPO_SUBIDA_MS);
        alarma.unref();
        subidasActivas.set(peticion, { nombre, alarma });
        continuar();
      },
    }, async (peticion, respuesta) => {
      const nombre = subidasActivas.get(peticion)?.nombre;
      if (nombre === undefined) throw new ErrorDeNegocio(400, "nombre-invalido", "El nombre del archivo no es válido");
      const pdf = cuerpoPdf.parse(peticion.body);
      if (pdf.length === 0) throw new ErrorDeNegocio(400, "pdf-vacio", "El archivo está vacío");
      if (!pdf.subarray(0, FIRMA_PDF.length).equals(FIRMA_PDF)) throw tipoIncorrecto();
      return respuesta.code(202).send(await biblioteca.subir(nombre, pdf));
    });
    listo();
  });
}
