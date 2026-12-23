import { stat } from "node:fs/promises";
import { cancion, listaCanciones } from "@lector/contratos";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { ErrorDeNegocio } from "../../nucleo/index.ts";
import type { Musica } from "../aplicacion/musica.ts";
import { FalloMusica, MAXIMO_BYTES, type MotivoFallo } from "../dominio/cancion.ts";
import { descargar } from "./descarga.ts";

const TIPOS_ADMITIDOS = /^(audio\/[\w.+-]+|application\/octet-stream)$/;
const MAXIMO_SUBIDAS_ACTIVAS = 3;
const MAXIMO_TIEMPO_SUBIDA_MS = 120_000;
const cuerpoAudio = z.instanceof(Buffer);
const cabeceraNombre = z.string().min(1).max(200);
const nombreDecodificado = cabeceraNombre.trim().min(1).refine((nombre) => !/\p{Cc}/u.test(nombre));
const parametros = z.object({ id: z.uuid() });
const errorParser = z.object({ code: z.literal("FST_ERR_CTP_BODY_TOO_LARGE") });

const ERRORES: Record<MotivoFallo, readonly [number, string, string]> = {
  vacio: [400, "audio-vacio", "El archivo está vacío"],
  tipo: [415, "tipo-no-admitido", "Solo se admite audio WAV, MP3, M4A u OGG"],
  grande: [413, "audio-demasiado-grande", "El audio supera los 50 MB"],
  larga: [422, "audio-demasiado-largo", "La canción dura más de 15 minutos"],
  proceso: [422, "audio-no-procesable", "No se pudo procesar el audio"],
  ocupado: [503, "musica-ocupada", "Hay demasiadas canciones en proceso"],
};

function errorDe(motivo: MotivoFallo): ErrorDeNegocio {
  const [estado, codigo, mensaje] = ERRORES[motivo];
  return new ErrorDeNegocio(estado, codigo, mensaje);
}

function nombreArchivo(cabecera: unknown): string {
  const codificado = cabeceraNombre.parse(cabecera);
  try {
    return nombreDecodificado.parse(decodeURIComponent(codificado));
  } catch {
    throw new ErrorDeNegocio(400, "nombre-invalido", "El nombre del archivo no es válido");
  }
}

function noEncontrada(): ErrorDeNegocio {
  return new ErrorDeNegocio(404, "no-encontrado", "Canción no encontrada");
}

export function registrarRutasMusica(
  servidor: FastifyInstance,
  musica: Musica,
  rutaAudio: (id: string) => string,
): void {
  servidor.get("/musica", () => listaCanciones.parse({ canciones: musica.listar() }));
  servidor.get("/musica/:id/audio", async (peticion, respuesta) => {
    const { id } = parametros.parse(peticion.params);
    if (musica.buscar(id) === undefined) throw noEncontrada();
    const archivo = rutaAudio(id);
    const bytes = await stat(archivo).then((datos) => datos.size, () => 0);
    if (bytes === 0) throw noEncontrada();
    return descargar(respuesta, archivo, bytes, peticion.headers.range);
  });
  servidor.delete("/musica/:id", async (peticion, respuesta) => {
    const { id } = parametros.parse(peticion.params);
    if (!await musica.borrar(id)) throw noEncontrada();
    return respuesta.code(204).send();
  });

  void servidor.register((subida, _opciones, listo) => {
    const activas = new Map<FastifyRequest, { nombre: string; alarma: ReturnType<typeof setTimeout> }>();
    function liberar(peticion: FastifyRequest, continuar: () => void): void {
      clearTimeout(activas.get(peticion)?.alarma);
      activas.delete(peticion);
      continuar();
    }
    subida.addHook("onResponse", (peticion, _respuesta, continuar) => {
      liberar(peticion, continuar);
    });
    subida.addHook("onTimeout", (peticion, _respuesta, continuar) => {
      liberar(peticion, continuar);
    });
    subida.addHook("onRequestAbort", liberar);
    subida.addContentTypeParser(TIPOS_ADMITIDOS, { parseAs: "buffer", bodyLimit: MAXIMO_BYTES }, (_peticion, cuerpo, fin) => {
      fin(null, cuerpo);
    });
    subida.setErrorHandler((error) => {
      if (errorParser.safeParse(error).success) throw errorDe("grande");
      if (error instanceof FalloMusica) throw errorDe(error.motivo);
      throw error;
    });
    subida.post("/musica", {
      bodyLimit: MAXIMO_BYTES,
      onRequest: (peticion, _respuesta, continuar) => {
        const tipo = peticion.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() ?? "";
        if (!TIPOS_ADMITIDOS.test(tipo)) throw errorDe("tipo");
        if (activas.size >= MAXIMO_SUBIDAS_ACTIVAS) throw errorDe("ocupado");
        const nombre = nombreArchivo(peticion.headers["x-nombre-archivo"]);
        const alarma = setTimeout(() => {
          peticion.raw.destroy();
        }, MAXIMO_TIEMPO_SUBIDA_MS);
        alarma.unref();
        activas.set(peticion, { nombre, alarma });
        continuar();
      },
    }, async (peticion, respuesta) => {
      const nombre = activas.get(peticion)?.nombre;
      if (nombre === undefined) throw new ErrorDeNegocio(400, "nombre-invalido", "El nombre del archivo no es válido");
      const audio = cuerpoAudio.parse(peticion.body);
      try {
        return await respuesta.code(201).send(cancion.parse(await musica.subir(nombre, audio)));
      } catch (error) {
        if (error instanceof FalloMusica) throw errorDe(error.motivo);
        throw error;
      }
    });
    listo();
  });
}
