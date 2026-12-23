import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cancion, errorApi, listaCanciones } from "@lector/contratos";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { crearContextoMusica } from "../../src/musica/index.ts";
import { abrirBase, type Contexto } from "../../src/nucleo/index.ts";
import { crearServidor } from "../../src/servidor.ts";
import { filtroDeEmpalme } from "../../src/musica/infraestructura/preparador-ffmpeg.ts";
import { audioSintetico, decodificar, empalmarEnPcm, silencioLargo, tono, tonoConSilencios } from "./audio-sintetico.ts";

const VERIFICACION: Contexto = {
  nombre: "prueba",
  crearVerificador: () => (valor) => valor === "valida",
  registrar() {
    return;
  },
};
const CABECERAS = { authorization: "Bearer valida" };
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const cierres: (() => Promise<void>)[] = [];

async function entorno() {
  const datos = await mkdtemp(join(tmpdir(), "lector-musica-"));
  const base = abrirBase(":memory:");
  const servidor = crearServidor({
    base,
    configuracion: { datos, puerto: 3000 },
    contextos: [VERIFICACION, crearContextoMusica()],
  });
  cierres.push(async () => {
    await servidor.close();
    base.close();
    await rm(datos, { recursive: true, force: true });
  });
  function subir(payload: Buffer, nombre?: string, tipo = "audio/wav", cabeceras: Record<string, string> = CABECERAS) {
    return servidor.inject({
      method: "POST",
      url: "/musica",
      headers: { ...cabeceras, "content-type": tipo, ...(nombre === undefined ? {} : { "x-nombre-archivo": nombre }) },
      payload,
    });
  }
  async function aceptar(payload: Buffer, nombre = "tema.wav", tipo = "audio/wav") {
    const respuesta = await subir(payload, encodeURIComponent(nombre), tipo);
    expect(respuesta.statusCode, respuesta.body).toBe(201);
    return cancion.parse(respuesta.json());
  }
  const pedir = (url: string, extra: Record<string, string> = {}) =>
    servidor.inject({ method: "GET", url, headers: { ...CABECERAS, ...extra } });
  return { datos, servidor, subir, aceptar, pedir };
}

let wav: Buffer;
let mp3: Buffer;
let m4a: Buffer;
let ogg: Buffer;

beforeAll(async () => {
  [wav, mp3, m4a, ogg] = await Promise.all([
    audioSintetico("wav", tono(3)),
    audioSintetico("mp3", tono(2)),
    audioSintetico("m4a", tono(2)),
    audioSintetico("ogg", tono(2)),
  ]);
});

afterEach(async () => {
  for (const cerrar of cierres.splice(0)) await cerrar();
});

describe("subida de música", () => {
  it("acepta WAV, MP3, M4A y OGG y responde 201 con la canción", async () => {
    const { aceptar } = await entorno();
    for (const [audio, nombre, tipo] of [
      [wav, "Lluvia suave.wav", "audio/wav"],
      [mp3, "tema.mp3", "audio/mpeg"],
      [m4a, "tema.m4a", "audio/mp4"],
      [ogg, "tema.ogg", "application/octet-stream"],
    ] as const) {
      const guardada = await aceptar(audio, nombre, tipo);
      expect(guardada.duracion).toBeGreaterThan(0.5);
      expect(guardada.bytes).toBeGreaterThan(0);
    }
  });

  it("muestra el nombre sin extensión y limitado a 80 caracteres", async () => {
    const { aceptar } = await entorno();
    expect((await aceptar(wav, "Lluvia suave.wav")).nombre).toBe("Lluvia suave");
    expect((await aceptar(wav, `${"a".repeat(100)}.wav`)).nombre).toHaveLength(80);
    expect((await aceptar(wav, "../../x/nombre.mp3")).nombre).toBe("nombre");
  });

  it("guarda el .m4a en la carpeta de datos y lo lista por orden de creación", async () => {
    const { aceptar, datos, pedir } = await entorno();
    const primera = await aceptar(wav, "uno.wav");
    const segunda = await aceptar(wav, "dos.wav");
    expect((await stat(join(datos, "musica", `${primera.id}.m4a`))).size).toBe(primera.bytes);
    const lista = listaCanciones.parse((await pedir("/musica")).json());
    expect(lista.canciones.map((c) => c.id)).toEqual([primera.id, segunda.id]);
    expect((await readdir(join(datos, "musica"))).sort()).toEqual([`${primera.id}.m4a`, `${segunda.id}.m4a`].sort());
  });

  it("valida por el contenido, no por la extensión", async () => {
    const { subir } = await entorno();
    const falso = await subir(Buffer.from("%PDF-1.7 no soy audio"), "cancion.mp3", "audio/mpeg");
    expect(falso.statusCode).toBe(415);
    expect(errorApi.parse(falso.json()).codigo).toBe("tipo-no-admitido");
    expect((await subir(wav, "tema.pdf")).statusCode).toBe(201);
  });

  it("rechaza tipos de contenido que no son audio, vacíos y nombres ausentes", async () => {
    const { subir } = await entorno();
    expect((await subir(wav, "a.wav", "application/pdf")).statusCode).toBe(415);
    expect((await subir(Buffer.alloc(0), "a.wav")).statusCode).toBe(400);
    expect((await subir(wav)).statusCode).toBe(400);
  });

  it("rechaza lo que supera 50 MB con un mensaje claro", async () => {
    const { subir } = await entorno();
    const respuesta = await subir(Buffer.alloc(50 * 1024 * 1024 + 1), "grande.wav");
    expect(respuesta.statusCode).toBe(413);
    expect(errorApi.parse(respuesta.json())).toMatchObject({ codigo: "audio-demasiado-grande", mensaje: "El audio supera los 50 MB" });
  });

  it("rechaza canciones de más de 15 minutos", async () => {
    const { subir, datos } = await entorno();
    const larga = await audioSintetico("wav", silencioLargo(16 * 60), 8000);
    const respuesta = await subir(larga, "larga.wav");
    expect(respuesta.statusCode).toBe(422);
    expect(errorApi.parse(respuesta.json()).codigo).toBe("audio-demasiado-largo");
    expect(await readdir(join(datos, "musica"))).toEqual([]);
  });

  it("rechaza audio con firma válida pero contenido ilegible", async () => {
    const { subir, datos } = await entorno();
    const roto = Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVE"), Buffer.alloc(64, 1)]);
    const respuesta = await subir(roto, "roto.wav");
    expect(respuesta.statusCode).toBe(422);
    expect(errorApi.parse(respuesta.json()).codigo).toBe("audio-no-procesable");
    expect(await readdir(join(datos, "musica"))).toEqual([]);
  });

  it("exige la credencial", async () => {
    const { subir, servidor } = await entorno();
    expect((await subir(wav, "a.wav", "audio/wav", {})).statusCode).toBe(401);
    expect((await servidor.inject({ method: "GET", url: "/musica" })).statusCode).toBe(401);
    expect((await servidor.inject({ method: "DELETE", url: "/musica/x" })).statusCode).toBe(401);
  });
});

describe("preparación para bucle", () => {
  it("el empalme enlaza el final con el inicio sin salto", async () => {
    const muestras = 4 * 44_100;
    const empalme = 2 * 44_100;
    const resultado = await empalmarEnPcm("sine=frequency=440:sample_rate=44100:duration=4", filtroDeEmpalme, muestras, empalme);
    expect(resultado.length).toBe(muestras - empalme);
    let saltoMaximo = 0;
    for (let i = 1; i < resultado.length; i++) saltoMaximo = Math.max(saltoMaximo, Math.abs((resultado[i] ?? 0) - (resultado[i - 1] ?? 0)));
    const salto = Math.abs((resultado.at(-1) ?? 0) - (resultado[0] ?? 0));
    expect(saltoMaximo).toBeGreaterThan(0.01);
    expect(salto).toBeLessThanOrEqual(saltoMaximo * 1.5);
  });

  it("la canción preparada no queda en silencio ni al inicio ni al final", async () => {
    const { aceptar, pedir } = await entorno();
    const guardada = await aceptar(await audioSintetico("wav", tono(4)), "bucle.wav");
    expect(guardada.duracion).toBeGreaterThan(2.6);
    expect(guardada.duracion).toBeLessThan(2.75);
    const muestras = await decodificar((await pedir(`/musica/${guardada.id}/audio`)).rawPayload);
    const pico = (trozo: Float32Array) => trozo.reduce((maximo, m) => Math.max(maximo, Math.abs(m)), 0);
    expect(pico(muestras.subarray(4000, 6000))).toBeGreaterThan(0.05);
    expect(pico(muestras.subarray(muestras.length - 6000, muestras.length - 4000))).toBeGreaterThan(0.05);
  });

  it("recorta el silencio de los extremos y mezcla la cola con el inicio", async () => {
    const { aceptar } = await entorno();
    const guardada = await aceptar(await audioSintetico("wav", tonoConSilencios(1, 3)), "silencio.wav");
    expect(guardada.duracion).toBeLessThan(2.6);
    expect(guardada.duracion).toBeGreaterThan(1.5);
  });

  it("iguala el volumen de canciones muy distintas", async () => {
    const { aceptar, pedir } = await entorno();
    const pico = async (audio: Buffer) => {
      const guardada = await aceptar(audio);
      const muestras = await decodificar((await pedir(`/musica/${guardada.id}/audio`)).rawPayload);
      return muestras.reduce((maximo, m) => Math.max(maximo, Math.abs(m)), 0);
    };
    const bajo = await pico(await audioSintetico("wav", "sine=frequency=330:duration=4:sample_rate=44100,volume=0.05[s]"));
    const alto = await pico(await audioSintetico("wav", "sine=frequency=330:duration=4:sample_rate=44100,volume=0.9[s]"));
    expect(Math.abs(20 * Math.log10(alto / bajo))).toBeLessThan(6);
  });
});

describe("descarga y borrado", () => {
  it("sirve el audio completo con Accept-Ranges", async () => {
    const { aceptar, pedir } = await entorno();
    const guardada = await aceptar(wav);
    const respuesta = await pedir(`/musica/${guardada.id}/audio`);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.headers["accept-ranges"]).toBe("bytes");
    expect(respuesta.headers["content-type"]).toBe("audio/mp4");
    expect(respuesta.rawPayload).toHaveLength(guardada.bytes);
  });

  it("atiende rangos con 206 y rechaza los inválidos con 416", async () => {
    const { aceptar, pedir } = await entorno();
    const guardada = await aceptar(wav);
    const completo = (await pedir(`/musica/${guardada.id}/audio`)).rawPayload;
    const parcial = await pedir(`/musica/${guardada.id}/audio`, { range: "bytes=10-19" });
    expect(parcial.statusCode).toBe(206);
    expect(parcial.headers["content-range"]).toBe(`bytes 10-19/${String(guardada.bytes)}`);
    expect(parcial.rawPayload.equals(completo.subarray(10, 20))).toBe(true);
    const cola = await pedir(`/musica/${guardada.id}/audio`, { range: "bytes=-5" });
    expect(cola.rawPayload.equals(completo.subarray(completo.length - 5))).toBe(true);
    const abierto = await pedir(`/musica/${guardada.id}/audio`, { range: `bytes=${String(guardada.bytes - 3)}-` });
    expect(abierto.rawPayload).toHaveLength(3);
    for (const range of [`bytes=${String(guardada.bytes)}-`, "bytes=20-10", "bytes=-", "bytes=abc"]) {
      const fuera = await pedir(`/musica/${guardada.id}/audio`, { range });
      expect(fuera.statusCode, range).toBe(416);
      expect(fuera.headers["content-range"]).toBe(`bytes */${String(guardada.bytes)}`);
    }
  });

  it("responde 404 si la canción no existe", async () => {
    const { pedir, servidor } = await entorno();
    expect((await pedir("/musica/00000000-0000-4000-8000-000000000000/audio")).statusCode).toBe(404);
    const borrar = await servidor.inject({ method: "DELETE", url: "/musica/00000000-0000-4000-8000-000000000000", headers: CABECERAS });
    expect(borrar.statusCode).toBe(404);
  });

  it("borra el archivo y la fila con 204", async () => {
    const { aceptar, pedir, servidor, datos } = await entorno();
    const guardada = await aceptar(wav);
    const borrar = await servidor.inject({ method: "DELETE", url: `/musica/${guardada.id}`, headers: CABECERAS });
    expect(borrar.statusCode).toBe(204);
    expect(listaCanciones.parse((await pedir("/musica")).json()).canciones).toEqual([]);
    expect((await pedir(`/musica/${guardada.id}/audio`)).statusCode).toBe(404);
    expect(await readdir(join(datos, "musica"))).toEqual([]);
  });
});
