import type { Bloque, PlanLectura, SolicitudEscucha } from "@lector/contratos";
import type { Avance } from "./biblioteca";
import { bloquesDeVentana } from "./descargas-bloques";
import {
  construirLineaDeTiempo, hayBloquesPendientes, inicioDeParrafo, parrafoEnTramo, tramoSiguiente, ubicar, ubicarAvance,
  type LineaDeTiempo, type ParteDeLinea, type TramoBloque,
} from "./linea-de-tiempo";

export const velocidades = [0.75, 1, 1.25, 1.5, 2] as const;
export type Velocidad = typeof velocidades[number];
export const tiemposDeApagado = [15, 30, 60] as const;
export type MinutosDeApagado = typeof tiemposDeApagado[number];

export interface RepositorioPreferenciasReproduccion {
  obtenerVelocidad(): Promise<Velocidad>;
  guardarVelocidad(velocidad: Velocidad): Promise<void>;
}

export interface RegistroDeEscucha {
  registrarTiempoEscuchado(segundos: number): void | Promise<void>;
  marcarLibroTerminado(libroId: string): void | Promise<void>;
}

export const registroNulo: RegistroDeEscucha = {
  registrarTiempoEscuchado: () => undefined,
  marcarLibroTerminado: () => undefined,
};

export interface ParteDeTexto {
  id: string;
  titulo: string;
  parrafos: readonly string[];
}

export interface MetadatosDeAudio {
  libro: string;
  parte: string;
}

export type EventoDeAudio =
  | { tipo: "posicion" | "reproduccion" | "pausa" | "fin"; segundo: number; uri: string }
  | { tipo: "error" };

export interface MotorDeAudio {
  cargar(uri: string, metadatos: MetadatosDeAudio, segundo: number, velocidad: Velocidad): Promise<void>;
  precargar(uri: string): void;
  reproducir(): Promise<void>;
  pausar(): number;
  saltar(segundo: number): Promise<void>;
  liberar(): void;
  cambiarVelocidad(velocidad: Velocidad): void;
  cambiarVolumen(volumen: number): void;
  suscribir(recibir: (evento: EventoDeAudio) => void | Promise<void>): () => void;
}

export interface FuenteDeBloques {
  uriLocal(bloqueId: string): Promise<string | null>;
  asegurar(libroId: string, bloques: readonly Bloque[]): void;
  descartar(bloqueId: string): Promise<void>;
  suscribir(avisar: () => void): () => void;
}

export type Temporizador = (accion: () => void, milisegundos: number) => () => void;

export interface OpcionesReproductor {
  libro: { id: string; titulo: string };
  plan: PlanLectura;
  partes: readonly ParteDeTexto[];
  avance: Avance | null;
  velocidad: Velocidad;
  volumen?: number;
  reloj: () => number;
  temporizador: Temporizador;
  motor: MotorDeAudio;
  fuente: FuenteDeBloques;
  registro?: RegistroDeEscucha;
  ventana?: number;
  intervaloPlanMs?: number;
  obtenerPlan(): Promise<PlanLectura>;
  informarEscucha(libroId: string, solicitud: SolicitudEscucha): Promise<void>;
  guardarAvance(avance: Avance): Promise<void>;
  guardarVelocidad(velocidad: Velocidad): Promise<void>;
}

export type FaseReproductor = "cargando" | "pausado" | "reproduciendo" | "generando" | "descargando" | "terminado";

export interface EstadoReproductor {
  estado: FaseReproductor;
  linea: LineaDeTiempo;
  parte: ParteDeLinea | null;
  parrafos: readonly string[];
  tramo: TramoBloque | null;
  parrafoActivo: number | null;
  posicion: number;
  duracionTotal: number;
  estimado: boolean;
  quiereReproducir: boolean;
  velocidad: Velocidad;
  apagarEn: number | null;
  minutosDeApagado: MinutosDeApagado | null;
  aviso: string | null;
  error: string | null;
}

interface PuntoActual {
  bloqueId: string;
  segundo: number;
  fraccion: number | null;
}

type CambioDeVista = Partial<Pick<EstadoReproductor, "estado" | "aviso" | "error" | "velocidad" | "apagarEn" | "minutosDeApagado">>;

const diezSegundos = 10_000;
const treintaSegundos = 30_000;
const mensajeSinPartes = "Este libro todavía no tiene partes para escuchar.";
const mensajeSinAudio = "No se pudo reproducir el audio. Reintenta más tarde.";

export function crearReproductor(opciones: OpcionesReproductor) {
  const { libro, motor, fuente, reloj, temporizador } = opciones;
  const registro = opciones.registro ?? registroNulo;
  const ventana = opciones.ventana ?? 4;
  const intervaloPlan = opciones.intervaloPlanMs ?? 5_000;
  const textos = new Map(opciones.partes.map((parte) => [parte.id, parte]));
  let plan = opciones.plan;
  let linea = construirLineaDeTiempo(plan);
  let punto: PuntoActual | null = null;
  let cargado: { bloqueId: string; uri: string } | null = null;
  let precargado: string | null = null;
  let quiere = false;
  let ultimoGuardado = reloj();
  let ultimoInforme = reloj();
  let marcaTiempo: number | null = null;
  let restoMs = 0;
  let terminadoRegistrado = false;
  let cancelarSondeo: (() => void) | undefined;
  let cancelarApagado: (() => void) | undefined;
  const reintentados = new Set<string>();
  const ciclo = new AbortController();
  const estaCerrado = () => ciclo.signal.aborted;
  let cola = Promise.resolve();
  const observadores = new Set<() => void>();

  function tramoActual(): TramoBloque | undefined {
    return punto === null ? undefined : linea.tramos.find((tramo) => tramo.bloqueId === punto?.bloqueId);
  }

  function derivar(base: Pick<EstadoReproductor, "estado" | "velocidad" | "apagarEn" | "minutosDeApagado" | "aviso" | "error">): EstadoReproductor {
    const tramo = tramoActual() ?? null;
    const parte = tramo === null ? null : linea.partes.at(tramo.indiceParte) ?? null;
    const segundo = tramo === null || punto === null ? 0 : Math.min(punto.segundo, tramo.duracion);
    return {
      ...base,
      linea,
      parte,
      parrafos: parte === null ? [] : textos.get(parte.capituloId)?.parrafos ?? [],
      tramo,
      parrafoActivo: tramo === null ? null : parrafoEnTramo(tramo, segundo),
      posicion: tramo === null ? 0 : tramo.inicio + segundo,
      duracionTotal: linea.duracionTotal,
      estimado: tramo !== null && !tramo.real,
      quiereReproducir: quiere,
    };
  }

  let vista = derivar({ estado: "cargando", velocidad: opciones.velocidad, apagarEn: null, minutosDeApagado: null, aviso: null, error: null });

  function actualizar(cambio: CambioDeVista = {}) {
    vista = derivar({ ...vista, ...cambio });
    for (const avisar of observadores) avisar();
  }

  function ubicacionActual() {
    const tramo = tramoActual();
    if (tramo === undefined || punto === null) return null;
    return ubicar(linea, tramo.inicio + Math.min(punto.segundo, tramo.duracion));
  }

  async function volcarTiempo(seguir: boolean) {
    if (marcaTiempo !== null) {
      restoMs += reloj() - marcaTiempo;
      marcaTiempo = seguir ? reloj() : null;
    }
    const segundos = Math.floor(restoMs / 1000);
    if (segundos < 1) return;
    restoMs -= segundos * 1000;
    try {
      await registro.registrarTiempoEscuchado(segundos);
    } catch {
      actualizar({ aviso: "No se pudo registrar el tiempo escuchado." });
    }
  }

  async function guardar() {
    ultimoGuardado = reloj();
    const ubicacion = ubicacionActual();
    if (ubicacion === null) return;
    try {
      await opciones.guardarAvance({
        libroId: libro.id, capituloId: ubicacion.parte.capituloId, parrafo: ubicacion.parrafo,
        segundo: ubicacion.segundoEnParte, fecha: new Date(ultimoGuardado).toISOString(),
      });
    } catch {
      actualizar({ aviso: "No se pudo guardar el avance." });
    }
  }

  function informar() {
    ultimoInforme = reloj();
    const ubicacion = ubicacionActual();
    if (ubicacion === null) return;
    void opciones.informarEscucha(libro.id, {
      capituloId: ubicacion.parte.capituloId, parrafo: ubicacion.parrafo, vozId: plan.vozId,
    }).catch(() => undefined);
  }

  function asegurarDescargas() {
    if (punto === null || estaCerrado()) return;
    fuente.asegurar(libro.id, bloquesDeVentana(plan, punto.bloqueId, ventana));
  }

  async function precargarSiguiente() {
    if (punto === null) return;
    const siguiente = tramoSiguiente(linea, punto.bloqueId);
    if (siguiente === undefined || !siguiente.real || precargado === siguiente.bloqueId) return;
    const uri = await fuente.uriLocal(siguiente.bloqueId);
    if (uri === null || estaCerrado()) return;
    precargado = siguiente.bloqueId;
    motor.precargar(uri);
  }

  function actualizarSegundo(segundo: number) {
    const tramo = tramoActual();
    if (punto === null || tramo === undefined) return;
    const limitado = Math.max(0, Math.min(segundo, tramo.duracion));
    punto = { ...punto, segundo: limitado };
    actualizar();
  }

  async function verificarApagado(pausarAlVencer = true) {
    if (vista.apagarEn === null || reloj() < vista.apagarEn) return false;
    cancelarApagado?.();
    cancelarApagado = undefined;
    quiere = false;
    actualizar({ apagarEn: null, minutosDeApagado: null, aviso: "Terminó el contador de apagado." });
    if (pausarAlVencer && vista.estado === "reproduciendo") await pausar();
    return true;
  }

  async function iniciar() {
    try {
      await motor.reproducir();
      if (estaCerrado()) return;
      ultimoGuardado = reloj();
      marcaTiempo = reloj();
      actualizar({ estado: "reproduciendo", aviso: null });
      void precargarSiguiente();
    } catch {
      if (estaCerrado()) return;
      motor.pausar();
      quiere = false;
      actualizar({ estado: "pausado", aviso: "No se pudo iniciar el audio. Vuelve a pulsar Reproducir." });
    }
  }

  async function pausar(segundo?: number) {
    const real = segundo ?? motor.pausar();
    quiere = false;
    actualizarSegundo(real);
    actualizar({ estado: "pausado" });
    await volcarTiempo(false);
    await guardar();
  }

  function esperar(tramo: TramoBloque) {
    if (vista.estado === "reproduciendo") motor.pausar();
    actualizar({
      estado: tramo.estado === "listo" ? "descargando" : "generando",
      aviso: tramo.estado === "fallido" ? "No se pudo generar este tramo. Se intentará de nuevo." : null,
    });
    asegurarDescargas();
  }

  async function prepararBloque(): Promise<void> {
    const tramo = tramoActual();
    if (tramo === undefined || punto === null) {
      actualizar({ estado: "pausado", aviso: mensajeSinPartes });
      return;
    }
    const uri = tramo.real ? await fuente.uriLocal(tramo.bloqueId) : null;
    if (estaCerrado()) return;
    if (uri === null) {
      esperar(tramo);
      return;
    }
    if (punto.fraccion !== null) punto = { ...punto, segundo: punto.fraccion * tramo.duracion, fraccion: null };
    const segundo = Math.min(punto.segundo, tramo.duracion);
    const parte = linea.partes.at(tramo.indiceParte);
    try {
      if (cargado?.bloqueId === tramo.bloqueId && cargado.uri === uri) {
        await motor.saltar(segundo);
      } else {
        if (vista.estado === "reproduciendo") motor.pausar();
        actualizar({ estado: "cargando", aviso: null });
        cargado = null;
        await motor.cargar(uri, { libro: libro.titulo, parte: parte?.titulo ?? libro.titulo }, segundo, vista.velocidad);
        if (estaCerrado()) return;
        cargado = { bloqueId: tramo.bloqueId, uri };
      }
    } catch {
      if (estaCerrado()) return;
      cargado = null;
      motor.liberar();
      if (!reintentados.has(tramo.bloqueId)) {
        reintentados.add(tramo.bloqueId);
        await fuente.descartar(tramo.bloqueId);
        esperar(tramo);
        return;
      }
      quiere = false;
      actualizar({ estado: "pausado", error: mensajeSinAudio });
      return;
    }
    actualizarSegundo(segundo);
    asegurarDescargas();
    if (quiere && !await verificarApagado()) {
      await iniciar();
    } else {
      actualizar({ estado: "pausado" });
      void precargarSiguiente();
    }
  }

  async function colocar(destino: number) {
    const ubicacion = ubicar(linea, destino);
    if (ubicacion === null) {
      punto = null;
      actualizar({ estado: "pausado", aviso: mensajeSinPartes });
      return;
    }
    const tramo = ubicacion.tramo;
    punto = {
      bloqueId: tramo.bloqueId,
      segundo: ubicacion.segundoEnBloque,
      fraccion: tramo.real || tramo.duracion === 0 ? null : ubicacion.segundoEnBloque / tramo.duracion,
    };
    await prepararBloque();
  }

  async function saltarA(destino: number) {
    const limitado = Math.max(0, Math.min(destino, linea.duracionTotal));
    const objetivo = ubicar(linea, limitado);
    await volcarTiempo(vista.estado === "reproduciendo");
    if (objetivo !== null) {
      const uri = objetivo.tramo.real ? await fuente.uriLocal(objetivo.tramo.bloqueId) : null;
      if (uri === null) quiere = true;
    }
    await colocar(limitado);
    if (estaCerrado()) return;
    informar();
    await guardar();
  }

  async function terminarLibro() {
    quiere = false;
    cargado = null;
    motor.liberar();
    const ultimo = linea.tramos.at(-1);
    if (ultimo !== undefined) punto = { bloqueId: ultimo.bloqueId, segundo: ultimo.duracion, fraccion: null };
    actualizar({ estado: "terminado", aviso: "Llegaste al final del libro." });
    await volcarTiempo(false);
    await guardar();
    if (terminadoRegistrado) return;
    terminadoRegistrado = true;
    try {
      await registro.marcarLibroTerminado(libro.id);
    } catch {
      actualizar({ aviso: "No se pudo marcar el libro como terminado." });
    }
  }

  async function finDeBloque() {
    if (punto === null) return;
    const siguiente = tramoSiguiente(linea, punto.bloqueId);
    if (siguiente === undefined) {
      await terminarLibro();
      return;
    }
    const cambiaParte = siguiente.indiceParte !== tramoActual()?.indiceParte;
    const vencido = await verificarApagado(false);
    quiere = !vencido;
    await volcarTiempo(quiere);
    punto = { bloqueId: siguiente.bloqueId, segundo: 0, fraccion: siguiente.real ? null : 0 };
    await prepararBloque();
    if (estaCerrado()) return;
    if (cambiaParte) informar();
    await guardar();
  }

  function informarError() {
    cargado = null;
    motor.liberar();
    quiere = false;
    actualizar({ estado: "pausado", error: mensajeSinAudio });
  }

  function ejecutar(operacion: () => void | Promise<void>) {
    cola = cola.then(async () => {
      if (!estaCerrado()) await operacion();
    }).catch(() => {
      if (!estaCerrado()) informarError();
    });
    return cola;
  }

  async function alRecibirEvento(evento: EventoDeAudio) {
    if (evento.tipo === "error") {
      informarError();
      return;
    }
    if (evento.uri !== cargado?.uri) return;
    const reproduciendo = vista.estado === "reproduciendo";
    if (evento.tipo === "fin") {
      if (!reproduciendo) return;
      actualizarSegundo(evento.segundo);
      await finDeBloque();
      return;
    }
    if (evento.tipo === "pausa") {
      if (reproduciendo) await pausar(evento.segundo);
      return;
    }
    if (vista.estado === "cargando" || vista.estado === "generando" || vista.estado === "descargando") return;
    if (evento.tipo === "reproduccion" && !reproduciendo && vista.estado === "pausado" && quiere) {
      ultimoGuardado = reloj();
      marcaTiempo = reloj();
      actualizarSegundo(evento.segundo);
      actualizar({ estado: "reproduciendo", aviso: null });
      return;
    }
    if (!reproduciendo) return;
    actualizarSegundo(evento.segundo);
    if (await verificarApagado()) return;
    const ahora = reloj();
    if (ahora - ultimoGuardado >= diezSegundos) {
      await volcarTiempo(true);
      await guardar();
    }
    if (ahora - ultimoInforme >= treintaSegundos) informar();
  }

  const desuscribirMotor = motor.suscribir((evento) => ejecutar(() => alRecibirEvento(evento)));

  async function reanudarEspera() {
    if (vista.estado === "generando" || vista.estado === "descargando") await prepararBloque();
  }

  async function actualizarPlan() {
    let nuevo: PlanLectura;
    try {
      nuevo = await opciones.obtenerPlan();
    } catch {
      return;
    }
    if (estaCerrado() || JSON.stringify(nuevo) === JSON.stringify(plan)) return;
    const anterior = vista.posicion;
    plan = nuevo;
    linea = construirLineaDeTiempo(plan);
    const tramo = tramoActual();
    if (tramo === undefined) {
      if (punto !== null) await colocar(anterior);
    } else {
      actualizar();
      await reanudarEspera();
    }
    asegurarDescargas();
    void precargarSiguiente();
  }

  function programarSondeo() {
    cancelarSondeo?.();
    if (estaCerrado()) return;
    cancelarSondeo = temporizador(() => {
      void ejecutar(async () => {
        if (hayBloquesPendientes(plan) || vista.estado === "reproduciendo") await actualizarPlan();
        programarSondeo();
      });
    }, intervaloPlan);
  }

  const desuscribirFuente = fuente.suscribir(() => {
    void ejecutar(async () => {
      await reanudarEspera();
      if (vista.estado === "reproduciendo" || vista.estado === "pausado") await precargarSiguiente();
    });
  });

  function vecina(desplazamiento: -1 | 1) {
    const indice = (vista.parte?.indice ?? 0) + desplazamiento;
    return indice < 0 ? undefined : linea.partes.at(indice);
  }

  return {
    leer: () => vista,
    suscribir: (avisar: () => void) => {
      observadores.add(avisar);
      return () => { observadores.delete(avisar); };
    },
    abrir: () => ejecutar(async () => {
      if (opciones.volumen !== undefined) motor.cambiarVolumen(opciones.volumen);
      const inicio = opciones.avance === null ? null : ubicarAvance(linea, opciones.avance);
      await colocar(inicio ?? 0);
      if (estaCerrado()) return;
      informar();
      programarSondeo();
      asegurarDescargas();
    }),
    alternar: () => ejecutar(async () => {
      if (vista.estado === "reproduciendo") {
        await pausar();
        return;
      }
      if (vista.estado === "cargando") return;
      if (vista.estado === "generando" || vista.estado === "descargando") {
        quiere = !quiere;
        actualizar();
        return;
      }
      await verificarApagado(false);
      quiere = true;
      const tramo = tramoActual();
      const alFinal = vista.estado === "terminado"
        || (tramo !== undefined && punto !== null && punto.segundo >= tramo.duracion && tramoSiguiente(linea, tramo.bloqueId) === undefined);
      if (alFinal) {
        terminadoRegistrado = false;
        await colocar(0);
        return;
      }
      if (cargado !== null && cargado.bloqueId === tramo?.bloqueId) await iniciar();
      else await prepararBloque();
    }),
    saltarA: (segundo: number) => ejecutar(() => saltarA(segundo)),
    saltarSegundos: (segundos: -15 | 30) => ejecutar(() => saltarA(vista.posicion + segundos)),
    saltarParrafo: (desplazamiento: -1 | 1) => ejecutar(async () => {
      const ubicacion = ubicacionActual();
      if (ubicacion === null) return;
      const destino = inicioDeParrafo(linea, ubicacion.parte.capituloId, ubicacion.parrafo + desplazamiento);
      if (destino !== null) {
        await saltarA(destino);
        return;
      }
      const parte = desplazamiento === 1 ? vecina(1) : vecina(-1) ?? ubicacion.parte;
      if (parte !== undefined) await saltarA(parte.inicio);
    }),
    irAParrafo: (indice: number) => ejecutar(async () => {
      const parte = vista.parte;
      if (parte === null || indice < 0) return;
      const destino = inicioDeParrafo(linea, parte.capituloId, indice);
      if (destino !== null) await saltarA(destino);
    }),
    saltarParte: (desplazamiento: -1 | 1) => ejecutar(async () => {
      const parte = vecina(desplazamiento);
      if (parte !== undefined) await saltarA(parte.inicio);
    }),
    irAParte: (capituloId: string) => ejecutar(async () => {
      const parte = linea.partes.find((candidata) => candidata.capituloId === capituloId);
      if (parte !== undefined) await saltarA(parte.inicio);
    }),
    reintentar: () => ejecutar(async () => {
      actualizar({ error: null });
      reintentados.clear();
      await prepararBloque();
    }),
    cambiarVelocidad: (velocidad: Velocidad) => ejecutar(async () => {
      try {
        await opciones.guardarVelocidad(velocidad);
        motor.cambiarVelocidad(velocidad);
        actualizar({ velocidad });
      } catch {
        actualizar({ aviso: "No se pudo cambiar la velocidad." });
      }
    }),
    cambiarVolumen(volumen: number) {
      if (!estaCerrado()) motor.cambiarVolumen(Math.min(1, Math.max(0, volumen)));
    },
    programarApagado: (minutos: MinutosDeApagado | null) => ejecutar(() => {
      cancelarApagado?.();
      cancelarApagado = undefined;
      actualizar({ apagarEn: minutos === null ? null : reloj() + minutos * 60_000, minutosDeApagado: minutos, aviso: null });
      if (minutos !== null) {
        cancelarApagado = temporizador(() => { void ejecutar(async () => { await verificarApagado(); }); }, minutos * 60_000);
      }
    }),
    revisarApagado: () => ejecutar(async () => { await verificarApagado(); }),
    actualizarPlan: () => ejecutar(actualizarPlan),
    cerrar() {
      if (estaCerrado()) return;
      const segundo = vista.estado === "reproduciendo" ? motor.pausar() : null;
      ciclo.abort();
      cancelarSondeo?.();
      cancelarApagado?.();
      desuscribirMotor();
      desuscribirFuente();
      observadores.clear();
      if (segundo !== null) {
        const tramo = tramoActual();
        if (punto !== null && tramo !== undefined) punto = { ...punto, segundo: Math.max(0, Math.min(segundo, tramo.duracion)) };
        vista = derivar({ ...vista, estado: "pausado" });
      }
      void volcarTiempo(false);
      if (segundo !== null) void guardar();
      motor.liberar();
    },
  };
}

export type Reproductor = ReturnType<typeof crearReproductor>;
