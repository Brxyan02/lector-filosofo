import type { Avance } from "./biblioteca";

export const velocidades = [0.75, 1, 1.25, 1.5, 2] as const;
export type Velocidad = typeof velocidades[number];
export const tiemposDeApagado = [15, 30, 60] as const;
type MinutosDeApagado = typeof tiemposDeApagado[number];

export interface RepositorioPreferenciasReproduccion {
  obtenerVelocidad(): Promise<Velocidad>;
  guardarVelocidad(velocidad: Velocidad): Promise<void>;
}

export interface CapituloReproductor {
  id: string;
  titulo: string;
  parrafos: readonly string[];
}

export interface AudioLocal {
  uri: string;
  duracion: number;
  duracionesParrafos: readonly number[];
}

export interface MetadatosDeAudio {
  libro: string;
  capitulo: string;
}

export type EventoDeAudio =
  | { tipo: "posicion" | "reproduccion" | "pausa" | "fin"; segundo: number }
  | { tipo: "error" };

export interface MotorDeAudio {
  cargar(uri: string, metadatos: MetadatosDeAudio, segundo: number, velocidad: Velocidad): Promise<void>;
  reproducir(): Promise<void>;
  pausar(): number;
  saltar(segundo: number): Promise<void>;
  liberar(): void;
  cambiarVelocidad(velocidad: Velocidad): void;
  suscribir(recibir: (evento: EventoDeAudio) => void | Promise<void>): () => void;
}

interface OpcionesReproductor {
  libro: { id: string; titulo: string };
  capitulos: readonly CapituloReproductor[];
  capituloInicial: string;
  avance: Avance | null;
  velocidad: Velocidad;
  reloj: () => number;
  motor: MotorDeAudio;
  obtenerAudio(capitulo: CapituloReproductor): Promise<AudioLocal | null>;
  guardarAvance(avance: Avance): Promise<void>;
  guardarVelocidad(velocidad: Velocidad): Promise<void>;
}

export interface EstadoReproductor {
  estado: "cargando" | "pausado" | "reproduciendo" | "terminado";
  capitulo: CapituloReproductor;
  parrafoActivo: number | null;
  velocidad: Velocidad;
  apagarEn: number | null;
  minutosDeApagado: MinutosDeApagado | null;
  segundo: number;
  duracion: number;
  descargado: boolean;
  aviso: string | null;
  error: string | null;
}

function iniciosDeParrafos(duraciones: readonly number[]) {
  let segundo = 0;
  return duraciones.map((duracion) => {
    const inicio = segundo;
    segundo += duracion;
    return inicio;
  });
}

function parrafoEn(inicios: readonly number[], segundo: number): number | null {
  let inferior = 0;
  let superior = inicios.length;
  while (inferior < superior) {
    const medio = Math.floor((inferior + superior) / 2);
    if ((inicios.at(medio) ?? 0) <= segundo) inferior = medio + 1;
    else superior = medio;
  }
  return inferior > 0 ? inferior - 1 : null;
}

export function crearReproductor(opciones: OpcionesReproductor) {
  const { libro, capitulos, motor, reloj } = opciones;
  const inicial = capitulos.find(({ id }) => id === opciones.capituloInicial) ?? capitulos.at(0);
  if (inicial === undefined) throw new Error("El libro no tiene capítulos.");
  const segundoInicial = opciones.avance?.capituloId === inicial.id ? opciones.avance.segundo : 0;
  let vista: EstadoReproductor = {
    estado: "cargando", capitulo: inicial, segundo: segundoInicial, velocidad: opciones.velocidad,
    parrafoActivo: null, duracion: 0, apagarEn: null, minutosDeApagado: null, descargado: false, aviso: null, error: null,
  };
  let inicios: number[] = [];
  let ultimoGuardado = reloj();
  const ciclo = new AbortController();
  const estaCerrado = () => ciclo.signal.aborted;
  let cola = Promise.resolve();
  const observadores = new Set<() => void>();

  function actualizar(cambio: Partial<EstadoReproductor>) {
    vista = { ...vista, ...cambio };
    for (const avisar of observadores) avisar();
  }

  function actualizarPosicion(segundo: number) {
    const limitada = Math.max(0, Math.min(segundo, vista.duracion));
    const parrafoActivo = parrafoEn(inicios, limitada);
    if (limitada !== vista.segundo || parrafoActivo !== vista.parrafoActivo) {
      actualizar({ segundo: limitada, parrafoActivo });
    }
  }

  async function guardar() {
    ultimoGuardado = reloj();
    try {
      await opciones.guardarAvance({
        libroId: libro.id, capituloId: vista.capitulo.id, parrafo: vista.parrafoActivo ?? 0,
        segundo: vista.segundo, fecha: new Date(ultimoGuardado).toISOString(),
      });
    } catch {
      actualizar({ aviso: "No se pudo guardar el avance." });
    }
  }

  async function iniciar() {
    actualizar({ estado: "cargando", aviso: null });
    try {
      await motor.reproducir();
      if (estaCerrado()) return;
      ultimoGuardado = reloj();
      actualizar({ estado: "reproduciendo" });
    } catch {
      if (estaCerrado()) return;
      motor.pausar();
      actualizar({ estado: "pausado", aviso: "No se pudo iniciar el audio. Vuelve a pulsar Reproducir." });
    }
  }

  async function abrirCapitulo(capitulo: CapituloReproductor, segundo: number, continuar: boolean, guardarCambio: boolean) {
    inicios = [];
    actualizar({
      estado: "cargando", capitulo, segundo, parrafoActivo: null, duracion: 0, descargado: false, aviso: null, error: null,
    });
    const audio = await opciones.obtenerAudio(capitulo);
    if (estaCerrado()) return;
    if (audio === null) {
      motor.liberar();
      actualizar(continuar ? { estado: "terminado", aviso: "Descarga el siguiente capítulo para continuar." } : { estado: "pausado" });
    } else {
      inicios = iniciosDeParrafos(audio.duracionesParrafos);
      const posicion = Math.min(segundo, audio.duracion);
      await motor.cargar(audio.uri, { libro: libro.titulo, capitulo: capitulo.titulo }, posicion, vista.velocidad);
      if (estaCerrado()) return;
      actualizar({ estado: "pausado", duracion: audio.duracion, descargado: true });
      actualizarPosicion(posicion);
      if (continuar && !await verificarApagado()) await iniciar();
    }
    if (guardarCambio) await guardar();
  }

  async function pausar(segundo = motor.pausar()) {
    actualizarPosicion(segundo);
    actualizar({ estado: "pausado" });
    await guardar();
  }

  async function verificarApagado(pausarAlVencer = true) {
    if (vista.apagarEn === null || reloj() < vista.apagarEn) return false;
    actualizar({ apagarEn: null, minutosDeApagado: null, aviso: "Terminó el contador de apagado." });
    if (pausarAlVencer && vista.estado === "reproduciendo") await pausar();
    return true;
  }

  function vecino(desplazamiento: -1 | 1) {
    const indice = capitulos.findIndex(({ id }) => id === vista.capitulo.id) + desplazamiento;
    return indice < 0 ? undefined : capitulos.at(indice);
  }

  async function terminar(continuar: boolean) {
    const siguiente = vecino(1);
    actualizar({ estado: "terminado" });
    if (siguiente !== undefined) {
      await abrirCapitulo(siguiente, 0, continuar, true);
      if (!continuar) actualizar({ aviso: "Terminó el contador de apagado." });
    }
    else {
      actualizar({ aviso: "Llegaste al final del libro." });
      await guardar();
    }
  }

  function informarError() {
    motor.liberar();
    actualizar({ estado: "pausado", descargado: false, error: "No se pudo reproducir el audio. Reintenta o vuelve a descargarlo." });
  }

  function ejecutar(operacion: () => void | Promise<void>) {
    cola = cola.then(async () => {
      if (!estaCerrado()) await operacion();
    }).catch(() => {
      if (!estaCerrado()) informarError();
    });
    return cola;
  }

  const desuscribir = motor.suscribir((evento) => {
    if (!vista.descargado && evento.tipo !== "error") return;
    const capitulo = vista.capitulo;
    return ejecutar(async () => {
      if (capitulo !== vista.capitulo || !vista.descargado) return;
      if (evento.tipo === "error") {
        informarError();
        return;
      }
      actualizarPosicion(evento.segundo);
      if (evento.tipo === "fin" && vista.estado === "reproduciendo") {
        await terminar(!await verificarApagado(false));
        return;
      }
      if (await verificarApagado()) return;
      if (evento.tipo === "reproduccion" && vista.estado !== "reproduciendo") {
        ultimoGuardado = reloj();
        actualizar({ estado: "reproduciendo", aviso: null });
      } else if (evento.tipo === "pausa" && vista.estado === "reproduciendo") {
        motor.pausar();
        await pausar(evento.segundo);
      } else if (vista.estado === "reproduciendo" && reloj() - ultimoGuardado >= 10_000) {
        await guardar();
      }
    });
  });

  async function saltar(segundo: number) {
    if (!vista.descargado) return;
    actualizarPosicion(segundo);
    await motor.saltar(vista.segundo);
    if (vista.estado === "terminado") actualizar({ estado: "pausado", aviso: null });
  }

  async function cambiarCapitulo(capitulo: CapituloReproductor | undefined) {
    if (capitulo === undefined || capitulo.id === vista.capitulo.id) return;
    const continuar = vista.estado === "reproduciendo";
    if (continuar) actualizarPosicion(motor.pausar());
    await abrirCapitulo(capitulo, 0, continuar, true);
  }

  return {
    leer: () => vista,
    suscribir: (avisar: () => void) => {
      observadores.add(avisar);
      return () => { observadores.delete(avisar); };
    },
    abrir: () => ejecutar(() => abrirCapitulo(vista.capitulo, vista.segundo, false, false)),
    alternar: () => ejecutar(async () => {
      if (!vista.descargado) return;
      if (vista.estado === "reproduciendo") await pausar();
      else {
        await verificarApagado();
        if (vista.estado === "terminado" || vista.segundo >= vista.duracion) await saltar(0);
        await iniciar();
      }
    }),
    saltarSegundos: (segundos: -15 | 30) => ejecutar(() => saltar(vista.segundo + segundos)),
    saltarParrafo: (desplazamiento: -1 | 1) => ejecutar(async () => {
      if (vista.parrafoActivo === null) return;
      const inicio = inicios.at(Math.max(0, vista.parrafoActivo + desplazamiento));
      if (inicio !== undefined) await saltar(inicio);
    }),
    irAParrafo: (indice: number) => ejecutar(async () => {
      const inicio = indice >= 0 ? inicios.at(indice) : undefined;
      if (inicio !== undefined) await saltar(inicio);
    }),
    saltarCapitulo: (desplazamiento: -1 | 1) => ejecutar(() => cambiarCapitulo(vecino(desplazamiento))),
    irACapitulo: (id: string) => ejecutar(() => cambiarCapitulo(capitulos.find((capitulo) => capitulo.id === id))),
    cambiarVelocidad: (velocidad: Velocidad) => ejecutar(async () => {
      try {
        await opciones.guardarVelocidad(velocidad);
        motor.cambiarVelocidad(velocidad);
        actualizar({ velocidad });
      } catch {
        actualizar({ aviso: "No se pudo cambiar la velocidad." });
      }
    }),
    programarApagado: (minutos: MinutosDeApagado | null) => ejecutar(() => {
      actualizar({ apagarEn: minutos === null ? null : reloj() + minutos * 60_000, minutosDeApagado: minutos, aviso: null });
    }),
    revisarApagado: () => ejecutar(async () => { await verificarApagado(); }),
    cerrar() {
      if (estaCerrado()) return;
      ciclo.abort();
      desuscribir();
      observadores.clear();
      const segundo = vista.estado === "reproduciendo" ? motor.pausar() : null;
      motor.liberar();
      if (segundo !== null) {
        actualizarPosicion(segundo);
        void guardar();
      }
    },
  };
}

export type Reproductor = ReturnType<typeof crearReproductor>;
