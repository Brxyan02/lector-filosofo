import { describe, expect, it, vi } from "vitest";
import { crearClienteApi, type TransporteHttp } from "../src/api";
import { planDeEjemplo } from "./plan-ejemplo";

const direccion = "http://servidor.example:8080";
const credencial = ["valor", "ficticio"].join("-");

describe("cliente HTTP de lectura", () => {
  it("pide el plan de lectura y lo valida", async () => {
    const plan = planDeEjemplo();
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(Response.json(plan))
      .mockResolvedValueOnce(Response.json({ libroId: "l1" }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    await expect(api.planLectura("l1")).resolves.toEqual(plan);
    expect(transporte.mock.calls[0]?.[0]).toBe(direccion + "/libros/l1/lectura");
    await expect(api.planLectura("l1")).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
  });

  it("informa el punto de escucha, espera 202 y rechaza cuerpos que incumplen el esquema", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    await expect(api.informarEscucha("l1", { capituloId: "c1", parrafo: 3, vozId: "v1" })).resolves.toBeUndefined();
    expect(transporte.mock.calls[0]).toEqual([direccion + "/libros/l1/escucha", expect.objectContaining({
      method: "POST", body: JSON.stringify({ capituloId: "c1", parrafo: 3, vozId: "v1" }),
    })]);
    await expect(api.informarEscucha("l1", { capituloId: "c1", parrafo: 3 })).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
    await expect(api.informarEscucha("l1", { capituloId: "c1", parrafo: -1 })).rejects.toMatchObject({ codigo: "SOLICITUD_INVALIDA" });
    expect(transporte).toHaveBeenCalledTimes(2);
  });

  it("descarga un bloque por rango y verifica el tamaño esperado", async () => {
    const transporte = vi.fn<TransporteHttp>()
      .mockResolvedValueOnce(new Response(new Uint8Array([3, 4]), { status: 206, headers: {
        "Content-Type": "audio/mp4", "Content-Length": "2", "Content-Range": "bytes 2-3/4",
      } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: { "Content-Type": "audio/mp4", "Content-Length": "2" } }));
    const api = crearClienteApi({ direccion, credencial, transporte });
    const escribir = vi.fn<(datos: Uint8Array, posicion: number) => void>();
    await expect(api.descargarBloqueEn("b1", escribir, { desde: 2, bytesEsperados: 4 })).resolves.toEqual({ desde: 2, bytesTotales: 4 });
    expect(escribir).toHaveBeenCalledWith(new Uint8Array([3, 4]), 2);
    expect(transporte.mock.calls[0]?.[0]).toBe(direccion + "/bloques/b1/audio");
    expect(new Headers(transporte.mock.calls[0]?.[1]?.headers).get("Range")).toBe("bytes=2-");
    await expect(api.descargarBloqueEn("b1", escribir, { bytesEsperados: 9 })).rejects.toMatchObject({ codigo: "RESPUESTA_INVALIDA" });
  });
});
