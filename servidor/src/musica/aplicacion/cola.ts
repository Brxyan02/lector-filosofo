import { FalloMusica } from "../dominio/cancion.ts";

export function crearCola(maximoActivos: number, maximoEnEspera: number) {
  let activos = 0;
  const esperando: (() => void)[] = [];

  function liberar(): void {
    const siguiente = esperando.shift();
    if (siguiente === undefined) activos -= 1;
    else siguiente();
  }

  return {
    async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
      if (activos >= maximoActivos) {
        if (esperando.length >= maximoEnEspera) throw new FalloMusica("ocupado");
        await new Promise<void>((resolver) => esperando.push(resolver));
      } else {
        activos += 1;
      }
      try {
        return await trabajo();
      } finally {
        liberar();
      }
    },
  };
}
