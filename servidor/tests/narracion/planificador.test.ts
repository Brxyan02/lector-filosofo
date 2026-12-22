import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { InjectOptions } from "fastify";
import { AJUSTES_LECTURA_POR_DEFECTO, ajustesLectura, listaVoces, planLectura, type PlanLectura } from "@lector/contratos";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { FalloNarracion, crearNarracion, type MotorVoz } from "../../src/narracion/index.ts";
import { abrirBase, type Contexto } from "../../src/nucleo/index.ts";
import { crearServidor } from "../../src/servidor.ts";

const headers = { authorization: `Bearer ${randomUUID()}` };
const acceso: Contexto = { nombre: "prueba", crearVerificador: () => () => true, registrar: vi.fn() };
const limpiar: (() => Promise<void>)[] = [];
const carpetaMuestra = mkdtempSync(join(tmpdir(), "muestra-"));
const muestra = join(carpetaMuestra, "muestra.wav");
const textoLiteral = '"Hola"\n$(echo hola); & |';

beforeAll(() => {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=d=0.1:r=24000", muestra]);
});
afterAll(() => { rmSync(carpetaMuestra, { recursive: true, force: true }); });
afterEach(async () => {
  for (const cerrar of limpiar.splice(0)) await cerrar();
});

const relleno = (marca: string) => `${marca} frase de relleno. `.repeat(220).trim();
const parrafosGrandes = Array.from({ length: 10 }, (_, k) => relleno(`B${String(k)}`));

interface CapituloPrueba { id: string; orden: number; tipo: string; parrafos: string[] }
const capitulosPorDefecto: CapituloPrueba[] = [
  { id: "pro", orden: 0, tipo: "prologo", parrafos: ["Prólogo breve."] },
  { id: "c", orden: 1, tipo: "contenido", parrafos: parrafosGrandes },
  { id: "nota", orden: 2, tipo: "nota", parrafos: ["Nota breve."] },
];

function crearMotor() {
  const estado = {
    textos: [] as string[], enVuelo: 0, maximoEnVuelo: 0, abiertos: 0, maximoAbiertos: 0, voces: [] as string[],
    fallos: { prefijo: "", veces: 0 }, colgarEn: "", compuerta: undefined as Promise<void> | undefined,
  };
  const esperarAborto = (señal: AbortSignal) => new Promise<never>((_, rechazar) => {
    señal.addEventListener("abort", () => { rechazar(new Error("abortado")); });
  });
  const motor: MotorVoz = (voz, señal) => {
    estado.abiertos++;
    estado.maximoAbiertos = Math.max(estado.maximoAbiertos, estado.abiertos);
    estado.voces.push(voz.id);
    return {
      async generar(texto, salida) {
        estado.enVuelo++;
        estado.maximoEnVuelo = Math.max(estado.maximoEnVuelo, estado.enVuelo);
        try {
          estado.textos.push(texto);
          if (estado.fallos.veces > 0 && texto.startsWith(estado.fallos.prefijo)) {
            estado.fallos.veces--;
            throw new Error("/ruta/privada");
          }
          if (estado.colgarEn === texto) {
            estado.colgarEn = "";
            await esperarAborto(señal);
          }
          if (estado.compuerta) await Promise.race([estado.compuerta, esperarAborto(señal)]);
          copyFileSync(muestra, salida);
          return 0.1;
        } finally {
          estado.enVuelo--;
        }
      },
      cerrar() {
        estado.abiertos--;
        return Promise.resolve();
      },
    };
  };
  const cerrarCompuerta = () => {
    let resolverApertura: () => void = () => undefined;
    estado.compuerta = new Promise<void>(resolver => { resolverApertura = resolver; });
    return () => { resolverApertura(); };
  };
  return { estado, motor, cerrarCompuerta };
}

const marcas = (textos: string[]) => textos.map(t => t.split(" ")[0] ?? "")
  .filter((marca, i, todas) => marca !== todas[i - 1]);

function escenario(motor?: MotorVoz, capitulos = capitulosPorDefecto) {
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
  base.exec("INSERT INTO libros(id,titulo,estado,creado) VALUES ('l','Libro','listo',CURRENT_TIMESTAMP),('otro','Otro','listo',CURRENT_TIMESTAMP)");
  base.exec("INSERT INTO capitulos(id,libro_id,orden,titulo,incluido,tipo) VALUES ('ajeno','otro',0,'Ajeno',1,'contenido')");
  for (const { id, orden, tipo, parrafos } of capitulos) {
    base.prepare("INSERT INTO capitulos(id,libro_id,orden,titulo,incluido,tipo) VALUES (?,?,?,?,1,?)")
      .run(id, "l", orden, `Título ${id}`, tipo);
    parrafos.forEach((texto, i) => {
      base.prepare("INSERT INTO parrafos(capitulo_id,orden,texto) VALUES (?,?,?)").run(id, i, texto);
    });
  }
  const pedir = (url: string, method: "GET" | "POST" | "PUT" = "GET", payload?: object) =>
    servidor.inject({ url, method, headers, ...(payload ? { payload } : {}) });
  const plan = async () => planLectura.parse((await pedir("/libros/l/lectura")).json());
  const estados = async () => Object.fromEntries(
    (await plan()).secciones.flatMap(s => s.bloques.map(b => [b.id, b.estado])),
  );
  const escuchar = (capituloId: string, parrafo: number, vozId?: string) =>
    pedir("/libros/l/escucha", "POST", { capituloId, parrafo, ...(vozId ? { vozId } : {}) });
  const ajustar = (cambios: Partial<typeof AJUSTES_LECTURA_POR_DEFECTO>) =>
    pedir("/ajustes", "PUT", { ...AJUSTES_LECTURA_POR_DEFECTO, ...cambios });
  const esperarEstados = (esperados: Record<string, string>) => vi.waitFor(async () => {
    expect(await estados()).toMatchObject(esperados);
  }, { timeout: 5000 });
  return {
    base, datos, pedir, plan, estados, escuchar, ajustar, esperarEstados,
    inyectar: (opciones: InjectOptions & { url: string }) => servidor.inject(opciones),
    reiniciar: async () => {
      await servidor.close();
      servidor = abrir();
      await servidor.ready();
    },
  };
}

function duracionArchivo(ruta: string) {
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ruta]).toString());
}

it("con los ajustes por defecto solo planifica el contenido y al activar el prólogo lo añade sin borrar nada", async () => {
  const { pedir, plan, ajustar } = escenario();
  const inicial = await plan();
  expect(inicial.secciones.map(s => s.capituloId)).toEqual(["c"]);
  expect(inicial.secciones[0]?.tipo).toBe("contenido");
  expect(inicial.secciones[0]?.bloques).toHaveLength(10);
  expect(ajustesLectura.parse((await pedir("/ajustes")).json())).toEqual(AJUSTES_LECTURA_POR_DEFECTO);
  const respuesta = await ajustar({ leerPrologo: true });
  expect(ajustesLectura.parse(respuesta.json()).leerPrologo).toBe(true);
  expect((await plan()).secciones.map(s => s.capituloId)).toEqual(["pro", "c"]);
  await ajustar({ leerPrologo: false, leerNotas: true });
  expect((await plan()).secciones.map(s => s.capituloId)).toEqual(["c", "nota"]);
});

it("valida los ajustes y exige vinculación", async () => {
  const { pedir, inyectar } = escenario();
  expect((await pedir("/ajustes", "PUT", { ...AJUSTES_LECTURA_POR_DEFECTO, adelanto: 11 })).statusCode).toBe(400);
  expect((await pedir("/ajustes", "PUT", { adelanto: 1 })).statusCode).toBe(400);
  expect((await inyectar({ url: "/ajustes", headers: {} })).statusCode).toBe(401);
  expect((await inyectar({ url: "/libros/l/lectura", headers: {} })).statusCode).toBe(401);
});

it("calcula bloques deterministas e idempotentes con estimaciones y totales", async () => {
  const { plan, pedir, base } = escenario();
  const primero = await plan();
  const segundo = await plan();
  expect(segundo).toEqual(primero);
  const bloques = primero.secciones.flatMap(s => s.bloques);
  expect(bloques.map(b => b.id)).toEqual(Array.from({ length: 10 }, (_, k) => `c-${String(k)}`));
  expect(bloques[3]).toMatchObject({
    capituloId: "c", orden: 3, parrafoInicio: 3, parrafoFin: 3, estado: "pendiente",
    duracion: null, duracionesParrafos: null, bytes: null, motivoFallo: null,
  });
  expect(bloques[3]?.duracionEstimada).toBeCloseTo((parrafosGrandes[3]?.length ?? 0) / 15);
  expect(primero.duracionListaTotal).toBe(0);
  const suma = bloques.reduce((total, b) => total + b.duracionEstimada, 0);
  expect(primero.duracionEstimadaTotal).toBeCloseTo(suma);
  expect(base.prepare("SELECT COUNT(*) AS n FROM bloques").get()?.n).toBe(12);
  expect((await pedir("/libros/inexistente/lectura")).statusCode).toBe(404);
  expect((await pedir("/libros/../lectura")).statusCode).toBeGreaterThanOrEqual(400);
});

it("agrupa párrafos pequeños en un solo bloque", async () => {
  const { plan } = escenario(undefined, [
    { id: "m", orden: 0, tipo: "contenido", parrafos: ["Uno.", "Dos.", "Tres."] },
  ]);
  const [bloque] = (await plan()).secciones.flatMap(s => s.bloques);
  expect(bloque).toMatchObject({ parrafoInicio: 0, parrafoFin: 2, caracteres: 13 });
});

it("deja en cola el bloque del punto y los siguientes según el adelanto, en orden y sin otros", async () => {
  const { estado, motor, cerrarCompuerta } = crearMotor();
  const abrir = cerrarCompuerta();
  const { escuchar, esperarEstados, estados } = escenario(motor);
  expect((await escuchar("c", 0)).statusCode).toBe(202);
  await esperarEstados({ "c-0": "generando", "c-1": "en-cola", "c-2": "en-cola", "c-3": "pendiente" });
  abrir();
  await esperarEstados({ "c-0": "listo", "c-1": "listo", "c-2": "listo" });
  expect(marcas(estado.textos)).toEqual(["B0", "B1", "B2"]);
  expect((await estados())["c-3"]).toBe("pendiente");
});

it("con adelanto 0 solo genera el bloque del punto de escucha", async () => {
  const { estado, motor } = crearMotor();
  const { escuchar, ajustar, esperarEstados } = escenario(motor);
  await ajustar({ adelanto: 0 });
  await escuchar("c", 4);
  await esperarEstados({ "c-4": "listo" });
  expect(marcas(estado.textos)).toEqual(["B4"]);
});

it("al saltar devuelve a pendiente lo encolado fuera de la ventana, conserva lo listo y genera primero el nuevo destino", async () => {
  const { estado, motor, cerrarCompuerta } = crearMotor();
  const abrir = cerrarCompuerta();
  const { escuchar, esperarEstados, estados, inyectar } = escenario(motor);
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "generando", "c-1": "en-cola", "c-2": "en-cola" });
  await escuchar("c", 7);
  expect(await estados()).toMatchObject({
    "c-0": "generando", "c-1": "pendiente", "c-2": "pendiente", "c-7": "en-cola", "c-8": "en-cola", "c-9": "en-cola",
  });
  abrir();
  await esperarEstados({ "c-0": "listo", "c-7": "listo", "c-8": "listo", "c-9": "listo" });
  expect(marcas(estado.textos)).toEqual(["B0", "B7", "B8", "B9"]);
  expect(await estados()).toMatchObject({ "c-1": "pendiente", "c-2": "pendiente" });
  await escuchar("c", 4);
  await esperarEstados({ "c-4": "listo", "c-6": "listo" });
  expect((await estados())["c-0"]).toBe("listo");
  const audio = await inyectar({ url: "/bloques/c-0/audio", headers });
  expect(audio.statusCode).toBe(200);
  expect(audio.rawPayload.length).toBeGreaterThan(0);
});

it("incorpora bloques nuevos a la ventana cuando el punto de escucha avanza", async () => {
  const { estado, motor } = crearMotor();
  const { escuchar, ajustar, esperarEstados } = escenario(motor);
  await ajustar({ adelanto: 1 });
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "listo", "c-1": "listo", "c-2": "pendiente" });
  await escuchar("c", 1);
  await esperarEstados({ "c-2": "listo", "c-3": "pendiente" });
  expect(marcas(estado.textos)).toEqual(["B0", "B1", "B2"]);
});

it("nunca genera dos bloques a la vez ni abre dos motores", async () => {
  const { estado, motor } = crearMotor();
  const { escuchar, ajustar, esperarEstados } = escenario(motor);
  await ajustar({ adelanto: 3 });
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "listo", "c-1": "listo", "c-2": "listo", "c-3": "listo" });
  expect(estado.maximoEnVuelo).toBe(1);
  expect(estado.maximoAbiertos).toBe(1);
});

it("reintenta una vez un párrafo fallido y continúa", async () => {
  const { estado, motor } = crearMotor();
  estado.fallos = { prefijo: "B0", veces: 1 };
  const { escuchar, ajustar, esperarEstados } = escenario(motor);
  await ajustar({ adelanto: 0 });
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "listo" });
  expect(estado.textos.filter(t => t.startsWith("B0")).length).toBeGreaterThan(1);
});

it("tras dos fallos deja el bloque fallido con motivo corto y lo reintenta al volver a entrar en la ventana", async () => {
  const { estado, motor } = crearMotor();
  estado.fallos = { prefijo: "B0", veces: 100 };
  const { escuchar, ajustar, esperarEstados, plan } = escenario(motor);
  await ajustar({ adelanto: 0 });
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "fallido" });
  expect(estado.textos).toHaveLength(2);
  const fallido = (await plan()).secciones[0]?.bloques[0];
  expect(fallido?.motivoFallo).toBeTruthy();
  expect(fallido?.motivoFallo).not.toContain("/");
  await escuchar("c", 0);
  expect(estado.textos).toHaveLength(2);
  expect((await plan()).secciones[0]?.bloques[0]?.estado).toBe("fallido");
  await escuchar("c", 5);
  await esperarEstados({ "c-0": "pendiente", "c-5": "listo" });
  estado.fallos.veces = 0;
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "listo" });
  expect((await plan()).secciones[0]?.bloques[0]?.motivoFallo).toBeNull();
});

it("reanuda tras un reinicio sin repetir los párrafos ya narrados y deja la suma de duraciones igual al archivo", async () => {
  const { estado, motor } = crearMotor();
  estado.colgarEn = "Dos.";
  const { escuchar, base, datos, reiniciar, esperarEstados, plan, ajustar } = escenario(motor, [
    { id: "m", orden: 0, tipo: "contenido", parrafos: ["Uno.", "Dos.", "Tres."] },
  ]);
  await ajustar({ adelanto: 0 });
  await escuchar("m", 0);
  await vi.waitFor(() => { expect(estado.textos).toEqual(["Uno.", "Dos."]); });
  expect(base.prepare("SELECT COUNT(*) AS n FROM parrafos_bloque").get()?.n).toBe(1);
  await reiniciar();
  await esperarEstados({ "m-0": "listo" });
  expect(estado.textos).toEqual(["Uno.", "Dos.", "Dos.", "Tres."]);
  const [bloque] = (await plan()).secciones.flatMap(s => s.bloques);
  expect(bloque?.duracionesParrafos?.[0]).toBeCloseTo(0.9);
  expect(bloque?.duracionesParrafos?.[1]).toBeCloseTo(0.9);
  expect(bloque?.duracionesParrafos?.[2]).toBeCloseTo(0.1);
  const suma = bloque?.duracionesParrafos?.reduce((a, b) => a + b, 0) ?? 0;
  expect(bloque?.duracion).toBeCloseTo(suma);
  const archivo = join(datos, "libros", "l", "bloques", "m-0.m4a");
  expect(Math.abs(suma - duracionArchivo(archivo))).toBeLessThan(0.2);
});

it("narra el texto como dato sin ejecutar nada", async () => {
  const { estado, motor } = crearMotor();
  const { escuchar, esperarEstados } = escenario(motor, [
    { id: "m", orden: 0, tipo: "contenido", parrafos: [textoLiteral] },
  ]);
  await escuchar("m", 0);
  await esperarEstados({ "m-0": "listo" });
  expect(estado.textos).toEqual([textoLiteral]);
});

it("usa una voz nueva de la tabla sin cambiar código y rechaza voces o identificadores inválidos", async () => {
  const { estado, motor } = crearMotor();
  const { escuchar, base, pedir, esperarEstados, plan } = escenario(motor);
  base.exec("INSERT INTO voces(id,nombre,idioma) VALUES ('otra','Otra','es')");
  expect(listaVoces.parse((await pedir("/voces")).json())).toHaveLength(2);
  expect((await escuchar("c", 0, "desconocida")).statusCode).toBe(404);
  expect((await escuchar("c", 0, "../otra")).statusCode).toBe(400);
  expect((await escuchar("ajeno", 0)).statusCode).toBe(404);
  expect((await pedir("/libros/inexistente/escucha", "POST", { capituloId: "c", parrafo: 0 })).statusCode).toBe(404);
  expect((await pedir("/libros/l/escucha", "POST", { parrafo: 0 })).statusCode).toBe(400);
  expect((await pedir("/libros/l/escucha", "POST", { capituloId: "c", parrafo: -1 })).statusCode).toBe(400);
  expect(estado.textos).toHaveLength(0);
  await escuchar("c", 0, "otra");
  await esperarEstados({ "c-0": "listo" });
  expect(new Set(estado.voces)).toEqual(new Set(["otra"]));
  expect((await plan()).vozId).toBe("otra");
});

it("reevalúa la planificación al cambiar los ajustes sin borrar audio", async () => {
  const { estado, motor } = crearMotor();
  const { escuchar, ajustar, esperarEstados, plan } = escenario(motor);
  await ajustar({ adelanto: 0 });
  await escuchar("pro", 0);
  await esperarEstados({ "c-0": "listo" });
  expect(marcas(estado.textos)).toEqual(["B0"]);
  await ajustar({ adelanto: 0, leerPrologo: true });
  await esperarEstados({ "pro-0": "listo", "c-0": "listo" });
  expect((await plan()).secciones.map(s => s.capituloId)).toEqual(["pro", "c"]);
  expect((await plan()).duracionListaTotal).toBeGreaterThan(0);
  await ajustar({ adelanto: 0, leerPrologo: false });
  expect((await plan()).secciones.map(s => s.capituloId)).toEqual(["c"]);
});

it("deja el bloque fallido sin tumbar el servidor cuando el motor no arranca", async () => {
  const { escuchar, ajustar, datos, esperarEstados, pedir } = escenario();
  const carpeta = join(datos, "voces", "narrador-diario");
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, "referencia.txt"), "Prueba");
  writeFileSync(join(carpeta, "referencia.wav"), "");
  vi.stubEnv("MOTOR_PYTHON", join(datos, "ausente"));
  try {
    await ajustar({ adelanto: 0 });
    await escuchar("c", 0);
    await esperarEstados({ "c-0": "fallido" });
    expect((await pedir("/libros/l/lectura")).json<PlanLectura>().secciones[0]?.bloques[0]?.motivoFallo).toMatch(/motor/i);
    expect((await pedir("/salud")).statusCode).toBe(200);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("informa si falta la referencia de la voz", async () => {
  const { escuchar, ajustar, esperarEstados, plan } = escenario();
  await ajustar({ adelanto: 0 });
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "fallido" });
  expect((await plan()).secciones[0]?.bloques[0]?.motivoFallo).toMatch(/referencia/i);
});

it("marca Memoria insuficiente cuando el sistema mata el proceso del motor", async () => {
  const { escuchar, ajustar, datos, esperarEstados, plan } = escenario();
  const carpeta = join(datos, "voces", "narrador-diario");
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, "referencia.txt"), "Prueba");
  writeFileSync(join(carpeta, "referencia.wav"), "");
  const programa = join(datos, "motor-muerto.sh");
  writeFileSync(programa, "#!/bin/sh\nkill -9 $$\n");
  chmodSync(programa, 0o755);
  vi.stubEnv("MOTOR_PYTHON", programa);
  try {
    await ajustar({ adelanto: 0 });
    await escuchar("c", 0);
    await esperarEstados({ "c-0": "fallido" });
    expect((await plan()).secciones[0]?.bloques[0]?.motivoFallo).toBe("Memoria insuficiente");
  } finally {
    vi.unstubAllEnvs();
  }
});

it("usa el motivo de memoria del motor aunque el reintento falle distinto", async () => {
  let intento = 0;
  const motor: MotorVoz = () => ({
    generar() {
      intento++;
      return Promise.reject(new FalloNarracion(intento === 1 ? "Memoria insuficiente" : "Motor de voz no disponible"));
    },
  });
  const { escuchar, ajustar, esperarEstados, plan } = escenario(motor);
  await ajustar({ adelanto: 0 });
  await escuchar("c", 0);
  await esperarEstados({ "c-0": "fallido" });
  expect((await plan()).secciones[0]?.bloques[0]?.motivoFallo).toBe("Memoria insuficiente");
});

it("de punta a punta: ajustes, plan, escucha, bloques listos y descarga por rangos", async () => {
  const { motor } = crearMotor();
  const { pedir, escuchar, ajustar, esperarEstados, plan, inyectar } = escenario(motor);
  await ajustar({ leerPrologo: true, adelanto: 1 });
  const antes = await plan();
  expect(antes.secciones.map(s => s.capituloId)).toEqual(["pro", "c"]);
  expect(antes.vozId).toBe("narrador-diario");
  expect((await escuchar("pro", 0)).statusCode).toBe(202);
  await esperarEstados({ "pro-0": "listo", "c-0": "listo", "c-1": "pendiente" });
  const despues = await plan();
  const bloque = despues.secciones.flatMap(s => s.bloques).find(b => b.id === "c-0");
  expect(bloque?.bytes).toBeGreaterThan(0);
  expect(bloque?.duracionesParrafos).toHaveLength(1);
  expect(despues.duracionListaTotal).toBeGreaterThan(0);
  expect(despues.duracionEstimadaTotal).toBeGreaterThan(despues.duracionListaTotal);
  const url = "/bloques/c-0/audio";
  const completo = await pedir(url);
  expect(completo.statusCode).toBe(200);
  expect(completo.headers["content-type"]).toBe("audio/mp4");
  expect(completo.headers["accept-ranges"]).toBe("bytes");
  expect(completo.rawPayload.length).toBe(bloque?.bytes);
  const rango = (range: string) => inyectar({ url, headers: { ...headers, range } });
  const parte = await rango("bytes=5-14");
  expect(parte.statusCode).toBe(206);
  expect(parte.headers["content-length"]).toBe("10");
  expect(parte.headers["content-range"]).toBe(`bytes 5-14/${String(bloque?.bytes)}`);
  expect(parte.rawPayload).toEqual(completo.rawPayload.subarray(5, 15));
  expect((await rango("bytes=-10")).rawPayload).toEqual(completo.rawPayload.subarray(-10));
  expect((await rango("bytes=999999999-")).statusCode).toBe(416);
  expect((await pedir("/bloques/c-5/audio")).statusCode).toBe(409);
  expect((await pedir("/bloques/no-existe/audio")).statusCode).toBe(404);
  expect((await pedir("/bloques/..%2Fx/audio")).statusCode).toBeGreaterThanOrEqual(400);
  expect((await pedir("/narraciones", "POST", { capituloId: "c", vozId: "narrador-diario" })).statusCode).toBe(404);
});
