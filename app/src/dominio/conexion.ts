import { respuestaVinculacion, solicitudVinculacion, type RespuestaVinculacion, type SolicitudVinculacion } from "@lector/contratos";
import { z } from "zod";
import type { PreferenciaTema } from "./tema";

const formaDireccion = z.string().trim().max(280).regex(/^https?:\/\/[\da-z.[\]:-]+\/?$/i);
export const direccionServidor = formaDireccion.transform((valor, contexto) => {
  const puertoEscrito = /:(\d+)\/?$/.exec(valor)?.[1];
  const puerto = puertoEscrito === undefined ? undefined : Number(puertoEscrito);
  try {
    if (puerto === undefined || (puerto > 0 && puerto <= 65535)) {
      const url = new URL(valor.toLowerCase());
      if (url.hostname && !url.username && !url.password && url.pathname === "/") return url.origin;
    }
  } catch {
    contexto.addIssue({ code: "custom", message: "La dirección no es válida." });
    return z.NEVER;
  }
  contexto.addIssue({ code: "custom", message: "La dirección no es válida." });
  return z.NEVER;
});

export function normalizarDireccion(valor: string): string {
  const resultado = direccionServidor.safeParse(valor);
  if (!resultado.success) throw new Error("Escribe la dirección del servidor con http:// o https://, sin rutas.");
  return resultado.data;
}

export interface Preferencias {
  direccion: string | null;
  tema: PreferenciaTema;
  vozId: string | null;
}

export interface RepositorioPreferencias {
  obtenerPreferencias(): Promise<Preferencias>;
  guardarDireccion(direccion: string): Promise<void>;
  guardarTema(tema: PreferenciaTema): Promise<void>;
  guardarVoz(vozId: string | null): Promise<void>;
}

export const credencialVinculacion = z.string().regex(/^[A-Za-z0-9._~+/-]+=*$/);
export const vinculacionGuardada = respuestaVinculacion.extend({
  direccion: direccionServidor,
  credencial: credencialVinculacion,
});
export type VinculacionGuardada = z.infer<typeof vinculacionGuardada>;

export interface AlmacenSeguro {
  leer(): Promise<VinculacionGuardada | null>;
  guardar(vinculacion: VinculacionGuardada): Promise<void>;
  borrar(): Promise<void>;
}

export type EstadoConexion =
  | { vinculado: false; direccion: string | null }
  | { vinculado: true; direccion: string; vinculacion: VinculacionGuardada };

type SolicitarVinculacion = (direccion: string, solicitud: SolicitudVinculacion) => Promise<RespuestaVinculacion>;

export function crearConexion(preferencias: RepositorioPreferencias, seguro: AlmacenSeguro, solicitar: SolicitarVinculacion) {
  let cola: Promise<unknown> = Promise.resolve();
  const serializar = <T>(operacion: () => Promise<T>): Promise<T> => {
    const resultado = cola.then(operacion);
    cola = resultado.catch(() => undefined);
    return resultado;
  };

  async function leer(): Promise<EstadoConexion> {
    const { direccion } = await preferencias.obtenerPreferencias();
    const guardada = await seguro.leer();
    return direccion !== null && guardada?.direccion === direccion
      ? { vinculado: true, direccion, vinculacion: guardada }
      : { vinculado: false, direccion };
  }

  return {
    leer: () => serializar(leer),
    vincular(direccionEscrita: string, solicitud: SolicitudVinculacion) {
      return serializar(async () => {
        const direccion = normalizarDireccion(direccionEscrita);
        const datos = solicitudVinculacion.safeParse({ ...solicitud, nombre: solicitud.nombre.trim() });
        if (!datos.success) throw new Error("Escribe un código de 6 dígitos y un nombre de hasta 40 caracteres.");
        const vinculacion = vinculacionGuardada.parse({ ...await solicitar(direccion, datos.data), direccion });
        await preferencias.guardarDireccion(direccion);
        await seguro.guardar(vinculacion);
        return { vinculado: true, direccion, vinculacion } satisfies EstadoConexion;
      });
    },
    desvincular() {
      return serializar(async () => {
        const { direccion } = await preferencias.obtenerPreferencias();
        await seguro.borrar();
        return { vinculado: false, direccion } satisfies EstadoConexion;
      });
    },
    invalidar(vinculacion: VinculacionGuardada) {
      return serializar(async (): Promise<EstadoConexion> => {
        const actual = await leer();
        if (!actual.vinculado || actual.direccion !== vinculacion.direccion
          || actual.vinculacion.credencial !== vinculacion.credencial
          || actual.vinculacion.dispositivoId !== vinculacion.dispositivoId) return actual;
        await seguro.borrar();
        return { vinculado: false, direccion: actual.direccion };
      });
    },
  };
}
