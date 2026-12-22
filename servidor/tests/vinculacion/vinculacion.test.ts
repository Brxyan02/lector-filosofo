import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { respuestaVinculacion } from "@lector/contratos";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { abrirBase, type Contexto } from "../../src/nucleo/index.ts";
import { crearServidor } from "../../src/servidor.ts";
import {
  contextoVinculacion,
  crearContextoVinculacion,
  generarCodigo,
  listarDispositivos,
  revocarDispositivo,
} from "../../src/vinculacion/index.ts";
import { crearDependenciasVinculacion } from "../../src/vinculacion/infraestructura/dependencias.ts";

const MINUTO = 60_000;
const INICIO = Date.UTC(2026, 0, 1);
const RUTA_CONSOLA = fileURLToPath(new URL("../../src/vinculacion/consola.ts", import.meta.url));
const contextoPrivado: Contexto = {
  nombre: "privado",
  registrar(servidor) {
    servidor.get("/privada", () => ({ disponible: true }));
  },
};

function preparar() {
  const carpeta = mkdtempSync(join(tmpdir(), "lector-vinculacion-"));
  const ruta = join(carpeta, "base.sqlite");
  const base = abrirBase(ruta);
  let ahora = INICIO;
  const reloj = () => ahora;
  const servidor = crearServidor({ base, contextos: [crearContextoVinculacion(reloj), contextoPrivado] });
  const dependencias = crearDependenciasVinculacion(base, reloj);

  function solicitar(codigo: string, nombre = "Mi celular") {
    return servidor.inject({ method: "POST", url: "/vinculacion", payload: { codigo, nombre } });
  }

  function privada(credencial?: string) {
    return servidor.inject({
      method: "GET",
      url: "/privada",
      headers: credencial === undefined ? {} : { authorization: `Bearer ${credencial}` },
    });
  }

  return {
    servidor,
    base,
    ruta,
    solicitar,
    privada,
    generar: () => generarCodigo(dependencias),
    listar: () => listarDispositivos(dependencias),
    revocar: (id: string) => revocarDispositivo(dependencias, id),
    avanzar(ms: number) {
      ahora += ms;
    },
    consola(...argumentos: string[]) {
      return execFileSync(process.execPath, [RUTA_CONSOLA, ...argumentos], {
        env: { DATOS: carpeta },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    },
    async cerrar() {
      await servidor.close();
      base.close();
      rmSync(carpeta, { recursive: true, force: true });
    },
  };
}

function codigoIncorrecto(codigo: string): string {
  return codigo === "000000" ? "000001" : "000000";
}

describe("vinculación del celular", () => {
  let prueba: ReturnType<typeof preparar>;
  beforeEach(() => { prueba = preparar(); });
  afterEach(async () => { await prueba.cerrar(); });

  async function vincular(codigo = prueba.generar()) {
    expect(codigo).toMatch(/^\d{6}$/);
    const respuesta = await prueba.solicitar(codigo);
    expect(respuesta.statusCode).toBe(201);
    expect(respuesta.headers["cache-control"]).toBe("no-store");
    return respuestaVinculacion.parse(respuesta.json());
  }

  it("registra el contexto por defecto y permite solicitar sin credencial", async () => {
    const servidor = crearServidor({ base: prueba.base });
    try {
      const codigo = generarCodigo(crearDependenciasVinculacion(prueba.base));
      const respuesta = await servidor.inject({
        method: "POST", url: "/vinculacion", payload: { codigo, nombre: "Mi celular" },
      });
      expect(contextoVinculacion.rutasPublicas).toEqual(["POST /vinculacion"]);
      expect(respuesta.statusCode).toBe(201);
    } finally {
      await servidor.close();
    }
  });

  it("emite 32 bytes aleatorios en base64url y consume el código", async () => {
    const codigo = prueba.generar();
    const { dispositivoId, credencial } = await vincular(codigo);
    expect(credencial).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(credencial, "base64url")).toHaveLength(32);
    expect(prueba.listar()).toEqual([
      { id: dispositivoId, nombre: "Mi celular", vinculado: "2026-01-01T00:00:00.000Z" },
    ]);
    expect((await prueba.solicitar(codigo)).statusCode).toBe(403);
  });

  it("no permite reutilizar un código en dos peticiones concurrentes", async () => {
    const codigo = prueba.generar();
    const respuestas = await Promise.all([prueba.solicitar(codigo), prueba.solicitar(codigo)]);
    expect(respuestas.map((respuesta) => respuesta.statusCode).sort()).toEqual([201, 403]);
    expect(prueba.listar()).toHaveLength(1);
  });

  it("rechaza el código al cumplirse los cinco minutos", async () => {
    const codigo = prueba.generar();
    prueba.avanzar(5 * MINUTO);
    expect((await prueba.solicitar(codigo)).statusCode).toBe(403);
  });

  it("invalida el código tras cinco fallos y no permite generar durante quince minutos", async () => {
    const codigo = prueba.generar();
    for (let intento = 0; intento < 4; intento++) {
      expect((await prueba.solicitar(codigoIncorrecto(codigo))).statusCode).toBe(403);
    }
    expect((await prueba.solicitar(codigoIncorrecto(codigo))).statusCode).toBe(429);
    expect((await prueba.solicitar(codigo)).statusCode).toBe(429);
    prueba.avanzar(15 * MINUTO - 1);
    expect(() => prueba.generar()).toThrow("Vinculación bloqueada");
    expect((await prueba.solicitar(codigo)).statusCode).toBe(429);
    prueba.avanzar(1);
    expect((await prueba.solicitar(codigo)).statusCode).toBe(403);
    await vincular();
  });

  it("reinicia la racha de fallos al vincular correctamente", async () => {
    const primero = prueba.generar();
    for (let intento = 0; intento < 4; intento++) {
      expect((await prueba.solicitar(codigoIncorrecto(primero))).statusCode).toBe(403);
    }
    await vincular(primero);
    const segundo = prueba.generar();
    expect((await prueba.solicitar(codigoIncorrecto(segundo))).statusCode).toBe(403);
    await vincular(segundo);
  });

  it("exige una credencial válida en las rutas privadas", async () => {
    const ausente = await prueba.privada();
    const falsa = await prueba.privada(Buffer.alloc(32).toString("base64url"));
    expect(ausente.statusCode).toBe(401);
    expect(falsa.statusCode).toBe(401);
    const { credencial } = await vincular();
    const respuesta = await prueba.privada(credencial);
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual({ disponible: true });
  });

  it("rechaza el cuarto dispositivo y libera la plaza al revocar", async () => {
    const primero = await vincular();
    await vincular();
    await vincular();
    const cuarto = prueba.generar();
    expect((await prueba.solicitar(cuarto)).statusCode).toBe(409);
    expect(prueba.revocar(primero.dispositivoId)).toBe(true);
    expect(prueba.revocar(primero.dispositivoId)).toBe(false);
    expect((await prueba.privada(primero.credencial)).statusCode).toBe(401);
    await vincular(cuarto);
    expect(prueba.listar()).toHaveLength(3);
  });

  it.each(["a".repeat(41), "celular\nnuevo", "celular\u007f", "celular\u0085"])("rechaza un nombre inválido", async (nombre) => {
    const codigo = prueba.generar();
    expect((await prueba.solicitar(codigo, nombre)).statusCode).toBe(400);
    await vincular(codigo);
  });

  it("comparte la base de datos con la consola y aplica su revocación inmediatamente", async () => {
    prueba.avanzar(Date.now() - INICIO);
    const codigo = prueba.consola("codigo");
    const { dispositivoId, credencial } = await vincular(codigo);
    const dispositivos = prueba.consola("dispositivos");
    expect(dispositivos).toContain(dispositivoId);
    expect(dispositivos).not.toContain(credencial);
    expect(prueba.consola("revocar", dispositivoId)).toBe("Dispositivo revocado");
    expect((await prueba.privada(credencial)).statusCode).toBe(401);
  });

  it("guarda solo huellas y no escribe los valores en los logs", async () => {
    const codigo = prueba.generar();
    expect(readFileSync(prueba.ruta).includes(codigo)).toBe(false);
    const { credencial } = await vincular(codigo);
    const huella = createHash("sha256").update(credencial).digest();
    const bytes = readFileSync(prueba.ruta);
    expect(bytes.includes(credencial)).toBe(false);
    expect(bytes.includes(huella)).toBe(true);
    expect(prueba.servidor.log.level).toBeUndefined();
    expect((await prueba.privada(credencial)).body).not.toContain(credencial);
    expect((await prueba.solicitar(codigo)).body).not.toContain(codigo);
  });
});
