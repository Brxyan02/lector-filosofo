import type { EventoDeAudio, MotorDeAudio, Velocidad } from "../dominio/reproductor";

export function crearMotorEnMemoria(): MotorDeAudio & {
  leer(): { uri: string; segundo: number; reproduciendo: boolean; velocidad: Velocidad; volumen: number; precargados: string[]; cargas: string[] };
  informar(segundo: number, tipo?: "posicion" | "reproduccion" | "pausa" | "fin"): Promise<void>;
  fallarProximaCarga(): void;
} {
  let uri = "";
  let segundo = 0;
  let reproduciendo = false;
  let velocidad: Velocidad = 1;
  let volumen = 1;
  let fallar = false;
  const precargados: string[] = [];
  const cargas: string[] = [];
  const observadores = new Set<(evento: EventoDeAudio) => void | Promise<void>>();
  return {
    cargar(nueva, _metadatos, desde, ritmo) {
      if (fallar) {
        fallar = false;
        return Promise.reject(new Error("No se pudo abrir."));
      }
      uri = nueva;
      cargas.push(nueva);
      segundo = desde;
      velocidad = ritmo;
      return Promise.resolve();
    },
    precargar(siguiente) { precargados.push(siguiente); },
    reproducir() { reproduciendo = true; return Promise.resolve(); },
    pausar() { reproduciendo = false; return segundo; },
    liberar() { reproduciendo = false; },
    saltar(destino) { segundo = destino; return Promise.resolve(); },
    cambiarVelocidad(ritmo) { velocidad = ritmo; },
    cambiarVolumen(nuevo) { volumen = nuevo; },
    suscribir(recibir) {
      observadores.add(recibir);
      return () => { observadores.delete(recibir); };
    },
    fallarProximaCarga() { fallar = true; },
    leer: () => ({ uri, segundo, reproduciendo, velocidad, volumen, precargados, cargas }),
    async informar(posicion, tipo = "posicion") {
      segundo = posicion;
      if (tipo === "fin" || tipo === "pausa") reproduciendo = false;
      for (const recibir of observadores) await recibir({ tipo, segundo, uri });
    },
  };
}
