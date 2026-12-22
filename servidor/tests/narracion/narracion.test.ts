import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listaVoces, trabajoNarracion } from "@lector/contratos";
import { afterEach, expect, it, vi } from "vitest";
import { abrirBase, type Contexto } from "../../src/nucleo/index.ts";
import { crearServidor } from "../../src/servidor.ts";
import { crearNarracion, type MotorVoz } from "../../src/narracion/index.ts";

const texto = '"Hola"\n$(echo hola); & |';
const vozId = "narrador-diario";
const headers = { authorization: `Bearer ${randomUUID()}` };
const acceso: Contexto = { nombre: "prueba", crearVerificador: () => () => true, registrar: vi.fn() };
const limpiar: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cerrar of limpiar.splice(0)) await cerrar();
});

function escenario(motor?: MotorVoz) {
  const datos = mkdtempSync(join(tmpdir(), "narracion-"));
  const base = abrirBase(":memory:");
  const abrir = () => crearServidor({
    configuracion: { datos, puerto: 3000 }, base, contextos: [acceso, crearNarracion(motor)],
  });
  let servidor = abrir();
  limpiar.push(async () => {
    await servidor.close();
    base.close();
    rmSync(datos, { recursive: true, force: true });
  });
  base.exec(`INSERT INTO libros(id,titulo,estado,creado) VALUES ('l','Libro','listo',CURRENT_TIMESTAMP);
    INSERT INTO capitulos (id, libro_id, orden, titulo, incluido, motivo_omitido) VALUES ('c','l',1,'Uno',1,NULL), ('omitido','l',2,'Dos',0,NULL)`);
  base.prepare("INSERT INTO parrafos(capitulo_id,orden,texto) VALUES ('c',1,?),('c',2,?)").run(texto,"Fin.");
  const pedir = (voz = vozId, capituloId = "c") => servidor.inject({
    method: "POST", url: "/narraciones", headers, payload: { vozId: voz, capituloId },
  });
  const iniciar = async (voz?: string) => {
    const respuesta = await pedir(voz);
    expect(respuesta.statusCode).toBe(202);
    const trabajo = trabajoNarracion.parse(respuesta.json());
    expect(trabajo.estado).toBe("en-cola");
    return `/narraciones/${trabajo.id}`;
  };
  const consultar = async (url: string, method: "GET" | "DELETE" = "GET") =>
    trabajoNarracion.parse((await servidor.inject({ url, method, headers })).json());
  const esperar = (url: string, estado: string) => vi.waitFor(async () => {
    const trabajo = await consultar(url);
    expect(trabajo.estado).toBe(estado);
    return trabajo;
  }, { timeout: 4000 });
  return { base, datos, servidor, pedir, iniciar, consultar, esperar, reiniciar: async () => {
    await servidor.close();
    servidor = abrir();
    await servidor.ready();
  } };
}

function sintetizar(salida: string) {
  execFileSync("ffmpeg", ["-v","error","-y","-f","lavfi","-i","sine=d=0.1:r=24000",salida]);
  return Promise.resolve(0.1);
}

it("rechaza capítulos omitidos y voces desconocidas y exige vinculación", async () => {
  const { servidor, pedir } = escenario();
  expect((await servidor.inject("/voces")).statusCode).toBe(401);
  expect((await pedir(vozId, "omitido")).statusCode).toBe(409);
  expect((await pedir("desconocida")).statusCode).toBe(404);
  expect((await pedir("../otra")).statusCode).toBe(400);
});

it("narra texto literal con una voz nueva, conserva las pausas y descarga por rangos", async () => {
  const frases: string[] = [];
  const { datos, servidor, iniciar, esperar, base } = escenario((voz) => ({
    generar(t, salida) {
      expect(voz.id).toBe("otra");
      frases.push(t);
      return sintetizar(salida);
    },
  }));
  base.exec("INSERT INTO voces(id,nombre,idioma) VALUES ('otra','Otra','es')");
  const voces = await servidor.inject({ url: "/voces", headers });
  expect(listaVoces.parse(voces.json())).toHaveLength(2);
  const larga = "Una frase. ".repeat(60).trim();
  base.prepare("UPDATE parrafos SET texto=? WHERE orden=2").run(larga);
  const ruta = await iniciar("otra");
  const { audio, parrafosHechos } = await esperar(ruta, "terminado");
  expect(parrafosHechos).toBe(2);
  expect(frases.shift()).toBe(texto);
  expect(frases.length).toBeGreaterThan(1);
  expect(frases.every(f => f.length <= 600)).toBe(true);
  expect(frases.join(" ")).toBe(larga);
  expect(audio?.duracionesParrafos[0]).toBeCloseTo(0.9);
  const duracion = Number(execFileSync("ffprobe", ["-v","error","-show_entries","format=duration",
    "-of","csv=p=0",join(datos,"libros/l/capitulos/c-otra.m4a")]).toString());
  const suma = audio?.duracionesParrafos.reduce((a,b) => a+b,0) ?? 0;
  expect(audio?.duracionTotal).toBeCloseTo(suma);
  expect(Math.abs(suma-duracion)).toBeLessThan(0.2);
  const url = `${ruta}/audio`;
  const completo = await servidor.inject({ url, headers });
  expect(completo.headers["content-type"]).toBe("audio/mp4");
  expect(completo.headers["accept-ranges"]).toBe("bytes");
  expect(completo.rawPayload.length).toBe(audio?.bytes);
  const rango = (range: string) => servidor.inject({ url, headers: { ...headers, range } });
  const parte = await rango("bytes=5-14");
  expect(parte.statusCode).toBe(206);
  expect(parte.headers["content-length"]).toBe("10");
  expect(parte.rawPayload).toEqual(completo.rawPayload.subarray(5,15));
  expect((await rango("bytes=-10")).rawPayload).toEqual(completo.rawPayload.subarray(-10));
  expect((await rango("bytes=999999-")).statusCode).toBe(416);
});

it("ejecuta en orden sin solapar motores y detiene solo el trabajo cancelado", async () => {
  const eventos: string[] = [];
  const { iniciar, consultar, esperar } = escenario((voz, señal) => ({
    generar: () => new Promise((_,rechazar) => {
      eventos.push(voz.id);
      señal.addEventListener("abort", () => { eventos.push("detenido"); rechazar(new Error()); });
    }),
  }));
  const uno = await iniciar();
  const dos = await iniciar();
  const tres = await iniciar();
  await vi.waitFor(() => { expect(eventos).toEqual([vozId]); });
  expect((await consultar(dos)).estado).toBe("en-cola");
  expect((await consultar(tres,"DELETE")).estado).toBe("cancelado");
  expect((await consultar(uno,"DELETE")).estado).toBe("cancelado");
  await esperar(dos,"en-curso");
  await vi.waitFor(() => { expect(eventos).toEqual([vozId,"detenido",vozId]); });
});

it("reintenta una vez y falla sin exponer detalles internos", async () => {
  const generar = vi.fn(() => Promise.reject(new Error("/ruta/privada")));
  const { iniciar, esperar } = escenario(() => ({ generar }));
  const trabajo = await esperar(await iniciar(),"fallido");
  expect(generar).toHaveBeenCalledTimes(2);
  expect(trabajo.motivoFallo).toBeTruthy();
  expect(trabajo.motivoFallo).not.toContain("/");
});

it("informa si falta la referencia sin impedir el arranque", async () => {
  const { iniciar, esperar } = escenario();
  expect((await esperar(await iniciar(),"fallido")).motivoFallo).toMatch(/referencia/i);
});

it("sobrevive a la caída del proceso de voz", async () => {
  const { datos, iniciar, esperar, servidor } = escenario();
  const carpeta = join(datos, "voces", vozId);
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, "referencia.txt"), "Prueba");
  writeFileSync(join(carpeta, "referencia.wav"), "");
  vi.stubEnv("MOTOR_PYTHON", join(datos, "ausente"));
  try {
    expect((await esperar(await iniciar(), "fallido")).motivoFallo).toMatch(/motor/i);
    expect((await servidor.inject("/salud")).statusCode).toBe(200);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("muestra el avance y reanuda sin repetir el primer párrafo", async () => {
  const frases: string[] = [];
  const { iniciar, consultar, reiniciar, esperar } = escenario((_, señal) => ({
    generar(t,salida) {
      frases.push(t);
      if (frases.length === 2) return new Promise((_,rechazar) => {
        señal.addEventListener("abort", () => { rechazar(new Error()); });
      });
      return sintetizar(salida);
    },
  }));
  const ruta = await iniciar();
  await vi.waitFor(() => { expect(frases).toHaveLength(2); });
  expect(await consultar(ruta)).toMatchObject({ estado: "en-curso", parrafosHechos: 1, parrafosTotales: 2 });
  await reiniciar();
  await esperar(ruta,"terminado");
  expect(frases).toEqual([texto,"Fin.","Fin."]);
});
