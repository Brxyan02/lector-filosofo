import type { FaseReproductor, Temporizador } from "./reproductor";

export interface MotorDeMusica {
  cargar(uri: string): Promise<void>;
  reproducir(): Promise<void>;
  pausar(): void;
  ponerVolumen(volumen: number): void;
  liberar(): void;
}

export interface FuenteDeFase {
  leer(): { estado: FaseReproductor };
  suscribir(avisar: () => void): () => void;
}

export interface OpcionesMusicaDeFondo {
  motor: MotorDeMusica;
  volumen: number;
  reloj: () => number;
  temporizador: Temporizador;
  alAvisar?: (aviso: string) => void;
  entradaMs?: number;
  salidaMs?: number;
  pasoMs?: number;
}

const avisoMusica = "No se pudo reproducir la música de fondo. Se escucha solo la voz.";

const limitar = (valor: number) => (Number.isFinite(valor) ? Math.min(1, Math.max(0, valor)) : 0);

export function debeSonarEn(fase: FaseReproductor, anterior: boolean): boolean {
  if (fase === "reproduciendo") return true;
  if (fase === "cargando") return anterior;
  return false;
}

export function crearMusicaDeFondo(opciones: OpcionesMusicaDeFondo) {
  const { motor, reloj, temporizador } = opciones;
  const entradaMs = opciones.entradaMs ?? 1_000;
  const salidaMs = opciones.salidaMs ?? 600;
  const pasoMs = opciones.pasoMs ?? 50;
  let objetivo = limitar(opciones.volumen);
  let uri: string | null = null;
  let cargada: string | null = null;
  let fallida: string | null = null;
  let debeSonar = false;
  let reproduciendo = false;
  let volumenActual = 0;
  let fundido: "entrada" | "salida" | null = null;
  let cancelarFundido: (() => void) | undefined;
  let liberada = false;
  let cola = Promise.resolve();

  function detenerFundido() {
    cancelarFundido?.();
    cancelarFundido = undefined;
    fundido = null;
  }

  function ponerVolumen(valor: number) {
    volumenActual = limitar(valor);
    motor.ponerVolumen(volumenActual);
  }

  function fundir(tipo: "entrada" | "salida", duracion: number, alTerminar?: () => void) {
    detenerFundido();
    fundido = tipo;
    const desde = volumenActual;
    const inicio = reloj();
    const paso = () => {
      if (liberada) return;
      const hasta = tipo === "entrada" ? objetivo : 0;
      const avance = duracion <= 0 ? 1 : Math.min(1, (reloj() - inicio) / duracion);
      ponerVolumen(desde + (hasta - desde) * avance);
      if (avance < 1) {
        cancelarFundido = temporizador(paso, pasoMs);
        return;
      }
      cancelarFundido = undefined;
      fundido = null;
      alTerminar?.();
    };
    cancelarFundido = temporizador(paso, pasoMs);
  }

  function avisar() {
    fallida = uri;
    opciones.alAvisar?.(avisoMusica);
  }

  async function entrar() {
    const destino = uri;
    if (destino === null || fallida === destino) return;
    const estabaSaliendo = fundido === "salida";
    detenerFundido();
    try {
      if (cargada !== destino) {
        if (reproduciendo) {
          motor.pausar();
          reproduciendo = false;
        }
        await motor.cargar(destino);
        if (liberada) return;
        cargada = destino;
      }
      if (!reproduciendo) {
        ponerVolumen(0);
        await motor.reproducir();
        if (liberada) return;
        reproduciendo = true;
      } else if (estabaSaliendo) {
        await motor.reproducir();
        if (liberada) return;
      }
    } catch {
      if (liberada) return;
      cargada = null;
      reproduciendo = false;
      avisar();
      return;
    }
    if (!debeSonar || uri !== destino) return;
    fundir("entrada", entradaMs);
  }

  function salir() {
    if (!reproduciendo) {
      detenerFundido();
      return;
    }
    if (fundido === "salida") return;
    fundir("salida", salidaMs, () => {
      motor.pausar();
      reproduciendo = false;
    });
  }

  function sincronizar() {
    cola = cola.then(async () => {
      if (liberada) return;
      if (debeSonar && uri !== null) await entrar();
      else salir();
    }).catch(() => undefined);
    return cola;
  }

  function cambiarFase(fase: FaseReproductor) {
    if (liberada) return;
    const nuevo = debeSonarEn(fase, debeSonar);
    if (nuevo === debeSonar) return;
    debeSonar = nuevo;
    void sincronizar();
  }

  return {
    cambiarFase,
    usarCancion(nueva: string | null) {
      if (liberada || (nueva === uri && fallida !== nueva)) return;
      uri = nueva;
      fallida = null;
      void sincronizar();
    },
    cambiarVolumen(valor: number) {
      objetivo = limitar(valor);
      if (liberada || !reproduciendo || fundido !== null) return;
      ponerVolumen(objetivo);
    },
    seguir(fuente: FuenteDeFase) {
      const aplicar = () => {
        const { estado } = fuente.leer();
        cambiarFase(estado);
      };
      aplicar();
      return fuente.suscribir(aplicar);
    },
    liberar() {
      if (liberada) return;
      liberada = true;
      detenerFundido();
      reproduciendo = false;
      motor.liberar();
    },
  };
}

export type MusicaDeFondo = ReturnType<typeof crearMusicaDeFondo>;
