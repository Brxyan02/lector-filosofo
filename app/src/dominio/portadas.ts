export interface AlmacenPortadas {
  existente(libroId: string): string | null;
  guardar(libroId: string, bytes: Uint8Array): Promise<string>;
  borrar(libroId: string): Promise<void>;
}

export interface OrigenPortadas {
  descargarPortada(libroId: string): Promise<Uint8Array>;
}

export interface ServicioPortadas {
  obtener(libroId: string): Promise<string | null>;
  olvidar(libroId: string): Promise<void>;
  reintentarFallidas(): void;
}

export function crearServicioPortadas(origen: OrigenPortadas | null, almacen: AlmacenPortadas): ServicioPortadas {
  const enCurso = new Map<string, Promise<string | null>>();
  const fallidas = new Set<string>();

  async function descargar(libroId: string): Promise<string | null> {
    if (origen === null || fallidas.has(libroId)) return null;
    try {
      return await almacen.guardar(libroId, await origen.descargarPortada(libroId));
    } catch {
      fallidas.add(libroId);
      return null;
    }
  }

  return {
    obtener(libroId) {
      const guardada = almacen.existente(libroId);
      if (guardada !== null) return Promise.resolve(guardada);
      const previa = enCurso.get(libroId);
      if (previa !== undefined) return previa;
      const nueva = descargar(libroId).finally(() => { enCurso.delete(libroId); });
      enCurso.set(libroId, nueva);
      return nueva;
    },
    async olvidar(libroId) {
      fallidas.delete(libroId);
      await almacen.borrar(libroId);
    },
    reintentarFallidas() {
      fallidas.clear();
    },
  };
}

function aHex(canal: number): string {
  return Math.round(canal * 255).toString(16).padStart(2, "0");
}

function hslAHex(tono: number, saturacion: number, luminosidad: number): string {
  const croma = saturacion * Math.min(luminosidad, 1 - luminosidad);
  const canal = (n: number) => {
    const k = (n + tono / 30) % 12;
    return luminosidad - croma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return `#${aHex(canal(0))}${aHex(canal(8))}${aHex(canal(4))}`;
}

export function colorPortada(titulo: string): string {
  let acumulado = 7;
  for (const caracter of titulo) acumulado = (acumulado * 31 + (caracter.codePointAt(0) ?? 0)) % 360_007;
  return hslAHex(acumulado % 360, 0.45, 0.3);
}

export const COLOR_TEXTO_PORTADA = "#FFFFFF";
