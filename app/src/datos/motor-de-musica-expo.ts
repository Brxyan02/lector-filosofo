import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { z } from "zod";
import type { MotorDeMusica } from "../dominio/musica-de-fondo";

const archivoDeAudio = z.string().regex(/^file:\/\/\//);
const estadoDeAudio = z.object({
  playing: z.boolean(),
  isLoaded: z.boolean(),
  error: z.string().nullish(),
});

const esperaCargaMs = 8_000;
const esperaInicioMs = 3_000;

function esperarEstado(
  reproductor: AudioPlayer, cumple: (estado: z.infer<typeof estadoDeAudio>) => boolean, limiteMs: number, mensaje: string,
  accion: () => void,
) {
  return new Promise<void>((resolver, rechazar) => {
    const suscripcion = reproductor.addListener("playbackStatusUpdate", (valor) => {
      const estado = estadoDeAudio.safeParse(valor);
      if (!estado.success || estado.data.error) terminar(new Error(mensaje));
      else if (cumple(estado.data)) terminar();
    });
    const tiempo = setTimeout(() => { terminar(new Error(mensaje)); }, limiteMs);
    function terminar(error?: Error) {
      clearTimeout(tiempo);
      suscripcion.remove();
      if (error === undefined) resolver();
      else rechazar(error);
    }
    try {
      accion();
    } catch {
      terminar(new Error(mensaje));
    }
  });
}

export function crearMotorDeMusicaExpo(): MotorDeMusica {
  let reproductor: AudioPlayer | undefined;
  let volumenActual = 0;

  return {
    async cargar(uri) {
      const local = archivoDeAudio.parse(uri);
      if (reproductor === undefined) {
        reproductor = createAudioPlayer(null, { updateInterval: 1_000 });
        reproductor.loop = true;
        reproductor.volume = volumenActual;
      }
      const actual = reproductor;
      actual.pause();
      let enPreparacion = false;
      await esperarEstado(actual, (estado) => {
        if (!estado.isLoaded) {
          enPreparacion = true;
          return false;
        }
        return enPreparacion;
      }, esperaCargaMs, "La música no se pudo abrir.", () => { actual.replace({ uri: local }); });
    },
    async reproducir() {
      const actual = reproductor;
      if (actual === undefined) throw new Error("No hay música preparada.");
      if (actual.playing) return;
      await esperarEstado(actual, (estado) => estado.playing, esperaInicioMs, "La música no empezó a tiempo.", () => { actual.play(); });
    },
    pausar() { reproductor?.pause(); },
    ponerVolumen(volumen) {
      volumenActual = volumen;
      if (reproductor !== undefined) reproductor.volume = volumen;
    },
    liberar() {
      reproductor?.release();
      reproductor = undefined;
    },
  };
}
