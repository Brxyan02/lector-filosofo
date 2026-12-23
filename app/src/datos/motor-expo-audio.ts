import { createAudioPlayer, preload, requestNotificationPermissionsAsync, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { z } from "zod";
import type { EventoDeAudio, MetadatosDeAudio, MotorDeAudio } from "../dominio/reproductor";

const archivoDeAudio = z.string().regex(/^file:\/\/\//);
const estadoDeAudio = z.object({
  currentTime: z.number().nonnegative(),
  didJustFinish: z.boolean(),
  playing: z.boolean(),
  isLoaded: z.boolean(),
  isBuffering: z.boolean(),
  error: z.string().nullish(),
});

const controles = {
  showSeekBackward: true,
  seekBackwardIntervalSeconds: 15,
  showSeekForward: true,
  seekForwardIntervalSeconds: 30,
};

function metadatosDe({ libro, parte }: MetadatosDeAudio) {
  return { title: libro, artist: parte, albumTitle: libro };
}

export function crearMotorExpoAudio(): MotorDeAudio {
  const escuchas = new Set<(evento: EventoDeAudio) => void | Promise<void>>();
  let reproductor: AudioPlayer | undefined;
  let desuscribir: (() => void) | undefined;
  let abortarCarga: (() => void) | undefined;
  let confirmarInicio: ((error?: Error) => void) | undefined;
  let generacion = 0;
  let reproduciendo = false;
  let cargando = false;
  let activo = false;
  let metadatos: MetadatosDeAudio | undefined;
  let uriActual = "";
  let volumenActual = 1;

  function emitir(evento: EventoDeAudio) {
    for (const recibir of escuchas) void recibir(evento);
  }

  function escuchar(actual: AudioPlayer) {
    const suscripcion = actual.addListener("playbackStatusUpdate", (valor) => {
      if (cargando) return;
      const estado = estadoDeAudio.safeParse(valor);
      if (!estado.success || estado.data.error) {
        confirmarInicio?.(new Error("No se pudo iniciar el audio."));
        emitir({ tipo: "error" });
        return;
      }
      const { currentTime: segundo, didJustFinish, playing, isBuffering } = estado.data;
      if (playing && !isBuffering) confirmarInicio?.();
      if (didJustFinish) {
        reproduciendo = false;
        emitir({ tipo: "fin", segundo, uri: uriActual });
      } else if (!isBuffering && playing !== reproduciendo) {
        reproduciendo = playing;
        emitir({ tipo: playing ? "reproduccion" : "pausa", segundo, uri: uriActual });
      } else {
        emitir({ tipo: "posicion", segundo, uri: uriActual });
      }
    });
    return () => { suscripcion.remove(); };
  }

  function preparar(actual: AudioPlayer, uri: string) {
    return new Promise<void>((resolver, rechazar) => {
      let enPreparacion = false;
      const suscripcion = actual.addListener("playbackStatusUpdate", (valor) => {
        const estado = estadoDeAudio.safeParse(valor);
        if (!estado.success || estado.data.error) terminar(new Error("El archivo de audio no se pudo abrir."));
        else if (!estado.data.isLoaded) enPreparacion = true;
        else if (enPreparacion) terminar();
      });
      const tiempo = setTimeout(() => { terminar(new Error("El audio tardó demasiado en abrirse.")); }, 8_000);
      function terminar(error?: Error) {
        clearTimeout(tiempo);
        suscripcion.remove();
        abortarCarga = undefined;
        if (error === undefined) resolver();
        else rechazar(error);
      }
      abortarCarga = () => { terminar(new Error("Se cerró la carga del audio.")); };
      try {
        actual.replace({ uri });
      } catch {
        terminar(new Error("El archivo de audio no se pudo abrir."));
      }
    });
  }

  return {
    async cargar(uri, nuevosMetadatos, segundo, velocidad) {
      const local = archivoDeAudio.parse(uri);
      const inicio = generacion;
      if (reproductor === undefined) {
        await setAudioModeAsync({ shouldPlayInBackground: true, playsInSilentMode: true, interruptionMode: "doNotMixPersistent" });
        if (generacion !== inicio) return;
        void requestNotificationPermissionsAsync().catch(() => undefined);
        reproductor = createAudioPlayer(null, { updateInterval: 250 });
        reproductor.volume = volumenActual;
        desuscribir = escuchar(reproductor);
      }
      const actual = reproductor;
      cargando = true;
      try {
        actual.pause();
        reproduciendo = false;
        await preparar(actual, local);
        if (generacion !== inicio) return;
        actual.shouldCorrectPitch = true;
        actual.setPlaybackRate(velocidad);
        if (segundo > 0) await actual.seekTo(segundo);
        if (generacion !== inicio) return;
        metadatos = nuevosMetadatos;
        uriActual = local;
        if (activo) actual.updateLockScreenMetadata(metadatosDe(metadatos));
      } finally {
        cargando = false;
      }
    },
    precargar(uri) {
      void preload(archivoDeAudio.parse(uri)).catch(() => undefined);
    },
    reproducir() {
      const actual = reproductor;
      if (actual === undefined || metadatos === undefined) return Promise.reject(new Error("No hay un audio preparado."));
      if (!activo) {
        actual.setActiveForLockScreen(true, metadatosDe(metadatos), controles);
        activo = true;
      }
      return new Promise<void>((resolver, rechazar) => {
        const limite = setTimeout(() => { terminar(new Error("El audio no empezó a tiempo.")); }, 3_000);
        function terminar(error?: Error) {
          clearTimeout(limite);
          confirmarInicio = undefined;
          if (error === undefined) resolver();
          else rechazar(error);
        }
        confirmarInicio = terminar;
        try {
          actual.play();
        } catch {
          terminar(new Error("No se pudo iniciar el audio."));
        }
      });
    },
    pausar() {
      reproductor?.pause();
      return reproductor?.currentTime ?? 0;
    },
    async saltar(segundo) { await reproductor?.seekTo(segundo); },
    cambiarVelocidad(velocidad) { reproductor?.setPlaybackRate(velocidad); },
    cambiarVolumen(volumen) {
      volumenActual = volumen;
      if (reproductor !== undefined) reproductor.volume = volumen;
    },
    liberar() {
      generacion++;
      abortarCarga?.();
      confirmarInicio?.(new Error("Se cerró el reproductor."));
      desuscribir?.();
      if (activo) reproductor?.setActiveForLockScreen(false);
      reproductor?.release();
      reproductor = undefined;
      desuscribir = undefined;
      uriActual = "";
      activo = false;
      reproduciendo = false;
    },
    suscribir(recibir) {
      escuchas.add(recibir);
      return () => { escuchas.delete(recibir); };
    },
  };
}
