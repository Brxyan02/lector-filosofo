import { describe, expect, it, vi } from "vitest";
import { crearClienteApi, type TransporteHttp } from "../src/api";

const direccion = "http://servidor.example:8080";
const credencial = ["valor", "ficticio"].join("-");
const cancion = { id: "m1", nombre: "Lluvia", duracion: 120.5, bytes: 4 };

function cliente(transporte: TransporteHttp) {
  return crearClienteApi({ direccion, credencial, transporte });
}

describe("cliente de música", () => {
  it("lista las canciones validando la respuesta", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(Response.json({ canciones: [cancion] }))
      .mockResolvedValueOnce(Response.json({ canciones: [{ id: "m1" }] }));
    const api = cliente(transporte);
    await expect(api.listarCanciones()).resolves.toEqual([cancion]);
    expect(transporte.mock.calls[0]?.[0]).toBe(direccion + "/musica");
    expect(new Headers(transporte.mock.calls[0]?.[1]?.headers).get("Authorization")).toBe(`Bearer ${credencial}`);
    await expect(api.listarCanciones()).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
  });

  it("sube el audio en bruto con el nombre codificado y espera 201", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(Response.json(cancion, { status: 201 }))
      .mockResolvedValueOnce(Response.json(cancion, { status: 200 }));
    const api = cliente(transporte);
    const datos = new Uint8Array([1, 2, 3, 4]).buffer;
    await expect(api.subirCancion("Lluvia ñ.mp3", datos)).resolves.toEqual(cancion);
    const [url, opciones] = transporte.mock.calls[0];
    expect(url).toBe(direccion + "/musica");
    expect(opciones.method).toBe("POST");
    expect(opciones.body).toBe(datos);
    expect(new Headers(opciones.headers).get("X-Nombre-Archivo")).toBe("Lluvia%20%C3%B1.mp3");
    await expect(api.subirCancion("Lluvia.mp3", datos)).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
  });

  it("rechaza antes de enviar un audio vacío, de más de 50 MB o con nombre inválido", async () => {
    const transporte = vi.fn<TransporteHttp>();
    const api = cliente(transporte);
    await expect(api.subirCancion("a.mp3", new ArrayBuffer(0))).rejects.toMatchObject({ codigo: "AUDIO_INVALIDO" });
    await expect(api.subirCancion("a.mp3", new ArrayBuffer(50 * 1024 * 1024 + 1))).rejects.toMatchObject({ codigo: "AUDIO_INVALIDO" });
    await expect(api.subirCancion("  ", new ArrayBuffer(4))).rejects.toMatchObject({ codigo: "AUDIO_INVALIDO" });
    expect(transporte).not.toHaveBeenCalled();
  });

  it("devuelve el mensaje del servidor cuando rechaza el audio", async () => {
    const transporte = vi.fn<TransporteHttp>().mockResolvedValue(
      Response.json({ codigo: "audio-no-admitido", mensaje: "El archivo no es un audio válido." }, { status: 415 }));
    await expect(cliente(transporte).subirCancion("a.mp3", new ArrayBuffer(4)))
      .rejects.toMatchObject({ codigo: "audio-no-admitido", message: "El archivo no es un audio válido.", estado: 415 });
  });

  it("borra una canción y espera 204", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const api = cliente(transporte);
    await api.borrarCancion("m1");
    expect(transporte.mock.calls[0]?.[0]).toBe(direccion + "/musica/m1");
    expect(transporte.mock.calls[0]?.[1]?.method).toBe("DELETE");
    await expect(api.borrarCancion("m1")).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
    await expect(api.borrarCancion("../x")).rejects.toMatchObject({ codigo: "SOLICITUD_INVALIDA" });
  });

  it("descarga el audio con rango y verifica el tamaño total", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(new Response(new Uint8Array([3, 4]), {
        status: 206, headers: { "Content-Type": "audio/mp4", "Content-Length": "2", "Content-Range": "bytes 2-3/4" },
      }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: { "Content-Type": "audio/mp4", "Content-Length": "2" } }));
    const api = cliente(transporte);
    const escribir = vi.fn<(datos: Uint8Array, posicion: number) => void>();
    await expect(api.descargarCancionEn("m1", escribir, { desde: 2, bytesEsperados: 4 })).resolves.toEqual({ desde: 2, bytesTotales: 4 });
    expect(escribir).toHaveBeenCalledWith(new Uint8Array([3, 4]), 2);
    expect(transporte.mock.calls[0]?.[0]).toBe(direccion + "/musica/m1/audio");
    expect(new Headers(transporte.mock.calls[0]?.[1]?.headers).get("Range")).toBe("bytes=2-");
    await expect(api.descargarCancionEn("m1", escribir, { desde: 0, bytesEsperados: 9 })).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
  });
});
