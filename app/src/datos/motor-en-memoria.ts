import type { EventoDeAudio, MotorDeAudio, Velocidad } from "../dominio/reproductor";

export function crearMotorEnMemoria(): MotorDeAudio & {
  leer(): { segundo: number; reproduciendo: boolean; velocidad: Velocidad };
  informar(segundo: number, tipo?: "posicion" | "pausa" | "fin"): Promise<void>;
} {
  let segundo = 0;
  let reproduciendo = false;
  let velocidad: Velocidad = 1;
  const observadores = new Set<(evento: EventoDeAudio) => void | Promise<void>>();
  return {
    cargar(_uri, _metadatos, desde, ritmo) {
      segundo = desde;
      velocidad = ritmo;
      return Promise.resolve();
    },
    reproducir() { reproduciendo = true; return Promise.resolve(); },
    pausar() { reproduciendo = false; return segundo; },
    liberar() { reproduciendo = false; },
    saltar(destino) { segundo = destino; return Promise.resolve(); },
    cambiarVelocidad(ritmo) { velocidad = ritmo; },
    suscribir(recibir) {
      observadores.add(recibir);
      return () => { observadores.delete(recibir); };
    },
    leer: () => ({ segundo, reproduciendo, velocidad }),
    async informar(posicion, tipo = "posicion") {
      segundo = posicion;
      if (tipo !== "posicion") reproduciendo = false;
      for (const recibir of observadores) await recibir({ tipo, segundo });
    },
  };
}
