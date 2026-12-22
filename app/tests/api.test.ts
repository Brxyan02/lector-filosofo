import { describe, expect, it, vi } from "vitest";
import { crearClienteApi, ErrorApi, type TransporteHttp } from "../src/api";

const direccion = "http://servidor.example:8080";
const credencial = ["valor", "ficticio"].join("-");
const libro = { id: "l1", titulo: "Ejemplo", estado: "procesando", motivoError: null, paginas: 0, creado: "2026-01-01" };
const capitulo = { id: "c1", libroId: "l1", titulo: "Capítulo uno", orden: 0, incluido: true, motivoOmitido: null, parrafos: ["Texto"] };
const voz = { id: "v1", nombre: "Voz de ejemplo", idioma: "es" };
const ajustes = {
  leerPrefacio: false, leerPrologo: true, leerIntroduccion: false, leerNotas: false, leerAgradecimientos: false, leerOtros: false, adelanto: 3,
};

describe("cliente HTTP", () => {
  it("implementa las rutas JSON y no envía cabecera a las rutas públicas", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(Response.json({ estado: "activo" }))
      .mockResolvedValueOnce(Response.json({ dispositivoId: "d1", credencial }))
      .mockResolvedValueOnce(Response.json([libro]))
      .mockResolvedValueOnce(Response.json(libro))
      .mockResolvedValueOnce(Response.json([capitulo]))
      .mockResolvedValueOnce(Response.json([voz]))
      .mockResolvedValueOnce(Response.json(ajustes))
      .mockResolvedValueOnce(Response.json(ajustes))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    expect(await api.salud()).toEqual({ estado: "activo" });
    expect(await api.vincular({ codigo: "000000", nombre: "Dispositivo de prueba" })).toEqual({ dispositivoId: "d1", credencial });
    expect(await api.listarLibros()).toEqual([libro]);
    expect(await api.obtenerLibro("l1")).toEqual(libro);
    expect(await api.listarCapitulos("l1")).toEqual([capitulo]);
    expect(await api.listarVoces()).toEqual([voz]);
    expect(await api.ajustes()).toEqual(ajustes);
    expect(await api.guardarAjustes(ajustes)).toEqual(ajustes);
    await api.borrarLibro("l1");
    expect(transporte.mock.calls.map(([url, opciones]) => [url, opciones.method ?? "GET"])).toEqual([
      [direccion + "/salud", "GET"], [direccion + "/vinculacion", "POST"], [direccion + "/libros", "GET"],
      [direccion + "/libros/l1", "GET"], [direccion + "/libros/l1/capitulos", "GET"],
      [direccion + "/voces", "GET"], [direccion + "/ajustes", "GET"], [direccion + "/ajustes", "PUT"],
      [direccion + "/libros/l1", "DELETE"],
    ]);
    expect(new Headers(transporte.mock.calls[0]?.[1]?.headers).has("Authorization")).toBe(false);
    expect(new Headers(transporte.mock.calls[1]?.[1]?.headers).has("Authorization")).toBe(false);
    expect(new Headers(transporte.mock.calls[2]?.[1]?.headers).get("Authorization")).toBe(`Bearer ${credencial}`);
  });

  it("envía un PDF en bruto y valida el nombre y contenido", async () => {
    const transporte = vi.fn<TransporteHttp>().mockResolvedValue(Response.json(libro, { status: 202 }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    const bytes = new TextEncoder().encode("%PDF-1.7\n").buffer;
    await expect(api.crearLibro("Ensayo ñ.pdf", bytes)).resolves.toEqual(libro);
    const opciones = transporte.mock.calls[0][1];
    const cabeceras = new Headers(opciones.headers);
    expect(cabeceras.get("Content-Type")).toBe("application/pdf");
    expect(cabeceras.get("X-Nombre-Archivo")).toBe("Ensayo%20%C3%B1.pdf");
    expect(opciones.body).toBe(bytes);
    await expect(api.crearLibro("Ensayo.pdf", new ArrayBuffer(6))).rejects.toMatchObject({ codigo: "PDF_INVALIDO" });
    await expect(api.crearLibro("Ensayo.pdf", new ArrayBuffer(50 * 1024 * 1024 + 1))).rejects.toMatchObject({ codigo: "PDF_INVALIDO" });
    expect(transporte).toHaveBeenCalledTimes(1);
  });

  it("valida los ajustes de lectura y admite una confirmación sin cuerpo", async () => {
    const transporte = vi.fn<TransporteHttp>().mockResolvedValue(new Response(null, { status: 204 }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    await expect(api.guardarAjustes(ajustes)).resolves.toEqual(ajustes);
    expect(transporte.mock.calls[0]).toEqual([direccion + "/ajustes", expect.objectContaining({
      method: "PUT", body: JSON.stringify(ajustes),
    })]);
    await expect(api.guardarAjustes({ ...ajustes, adelanto: 11 })).rejects.toMatchObject({ codigo: "SOLICITUD_INVALIDA" });
    expect(transporte).toHaveBeenCalledTimes(1);
  });

  it("descarga una portada JPEG y rechaza contenido que no lo es o es demasiado grande", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const cabeceras = { "Content-Type": "image/jpeg" };
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(new Response(jpeg, { headers: cabeceras }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4]), { headers: cabeceras }))
      .mockResolvedValueOnce(new Response(jpeg, { headers: { "Content-Type": "text/html" } }))
      .mockResolvedValueOnce(Response.json({ codigo: "no-encontrado", mensaje: "Sin portada" }, { status: 404 }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    expect(await api.descargarPortada("l1")).toEqual(jpeg);
    expect(transporte.mock.calls[0]?.[0]).toBe(direccion + "/libros/l1/portada");
    await expect(api.descargarPortada("l1")).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
    await expect(api.descargarPortada("l1")).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
    await expect(api.descargarPortada("l1")).rejects.toMatchObject({ estado: 404 });
  });

  it("cancela el sondeo y la solicitud aunque el transporte no conteste", async () => {
    const transporte = vi.fn<TransporteHttp>().mockImplementation(() => new Promise(() => undefined));
    const api = crearClienteApi({ direccion, credencial, transporte });
    const control = new AbortController();
    const resultado = api.obtenerLibro("l1", control.signal);
    control.abort();
    await expect(resultado).rejects.toMatchObject({ codigo: "SOLICITUD_CANCELADA" });
    expect(transporte.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it("admite un rango y valida la longitud de la respuesta de audio", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { status: 206, headers: {
        "Content-Type": "audio/mp4", "Content-Length": "2", "Content-Range": "bytes 2-3/4",
      } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { headers: { "Content-Type": "audio/mp4", "Content-Length": "2" } }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    const audio = await api.descargarAudio("n1", { desde: 2, bytesEsperados: 4 });
    expect(audio).toMatchObject({ desde: 2, bytesTotales: 4 });
    expect(new Uint8Array(audio.datos)).toEqual(new Uint8Array([1, 2]));
    expect(new Headers(transporte.mock.calls[0]?.[1]?.headers).get("Range")).toBe("bytes=2-");
    await expect(api.descargarAudio("n1")).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
  });

  it("envía el audio por bloques y falla si el flujo excede la longitud declarada", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(new Response(new ReadableStream({
        start(control) {
          control.enqueue(new Uint8Array([1, 2]));
          control.enqueue(new Uint8Array([3]));
          control.close();
        },
      }), { headers: { "Content-Type": "audio/mp4", "Content-Length": "3" } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: { "Content-Type": "audio/mp4", "Content-Length": "1" } }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    const escribir = vi.fn<(datos: Uint8Array, posicion: number) => Promise<void>>().mockResolvedValue(undefined);
    await expect(api.descargarAudioEn("n1", escribir, { bytesEsperados: 3 })).resolves.toEqual({ desde: 0, bytesTotales: 3 });
    expect(escribir.mock.calls.map(([datos, posicion]) => [[...datos], posicion])).toEqual([[[1, 2], 0], [[3], 2]]);
    await expect(api.descargarAudioEn("n1", escribir, { bytesEsperados: 1 })).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
    expect(escribir).toHaveBeenCalledTimes(2);
  });

  it("distingue errores de servidor, vinculación, formato y red", async () => {
    const alNoVinculado = vi.fn();
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(Response.json({ codigo: "LIBRO_NO_ENCONTRADO", mensaje: "No existe" }, { status: 404 }))
      .mockResolvedValueOnce(new Response("Inválida", { status: 401 }))
      .mockResolvedValueOnce(Response.json([{ id: "incompleto" }]))
      .mockRejectedValueOnce(new TypeError("Sin red"));
    const api = crearClienteApi({ direccion, credencial, transporte, alNoVinculado });
    await expect(api.obtenerLibro("l1")).rejects.toMatchObject({ codigo: "LIBRO_NO_ENCONTRADO", estado: 404 });
    await expect(api.listarLibros()).rejects.toMatchObject({ codigo: "NO_VINCULADO", estado: 401 });
    expect(alNoVinculado).toHaveBeenCalledOnce();
    await expect(api.listarLibros()).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
    await expect(api.listarLibros()).rejects.toMatchObject({ codigo: "RED_NO_DISPONIBLE" });
    await expect(api.obtenerLibro("..")).rejects.toBeInstanceOf(ErrorApi);
  });

  it("limita el tiempo de la lectura del cuerpo aunque el transporte no atienda la cancelación", async () => {
    const respuesta = new Response(new ReadableStream());
    const transporte = vi.fn<TransporteHttp>().mockResolvedValue(respuesta);
    const api = crearClienteApi({ direccion, credencial, transporte, esperaMs: 10 });
    await expect(api.listarLibros()).rejects.toMatchObject({ codigo: "TIEMPO_AGOTADO" });
    expect(transporte.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });
});
