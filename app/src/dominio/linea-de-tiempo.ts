import type { Bloque, EstadoBloque, PlanLectura, TipoCapitulo } from "@lector/contratos";

export interface TramoBloque {
  bloqueId: string;
  capituloId: string;
  indiceParte: number;
  orden: number;
  inicio: number;
  fin: number;
  duracion: number;
  real: boolean;
  estado: EstadoBloque;
  parrafoInicio: number;
  parrafoFin: number;
  iniciosParrafos: readonly number[] | null;
  bytes: number | null;
}

export interface ParteDeLinea {
  capituloId: string;
  titulo: string;
  tipo: TipoCapitulo;
  indice: number;
  inicio: number;
  fin: number;
}

export interface LineaDeTiempo {
  tramos: readonly TramoBloque[];
  partes: readonly ParteDeLinea[];
  cortes: readonly number[];
  duracionTotal: number;
}

export interface Ubicacion {
  tramo: TramoBloque;
  parte: ParteDeLinea;
  segundoEnBloque: number;
  segundoEnParte: number;
  parrafo: number;
}

export type ClaseDeTramo = "reproducido" | "listo" | "generando" | "sin-generar";

export interface SegmentoDeBarra {
  inicio: number;
  fin: number;
  clase: ClaseDeTramo;
  estimado: boolean;
}

function iniciosDeParrafos(duraciones: readonly number[]) {
  let acumulado = 0;
  return duraciones.map((duracion) => {
    const inicio = acumulado;
    acumulado += duracion;
    return inicio;
  });
}

function tramoDe(bloque: Bloque, indiceParte: number, inicio: number): TramoBloque {
  const real = bloque.estado === "listo" && bloque.duracion !== null;
  const duracion = real && bloque.duracion !== null ? bloque.duracion : bloque.duracionEstimada;
  return {
    bloqueId: bloque.id,
    capituloId: bloque.capituloId,
    indiceParte,
    orden: bloque.orden,
    inicio,
    fin: inicio + duracion,
    duracion,
    real,
    estado: bloque.estado,
    parrafoInicio: bloque.parrafoInicio,
    parrafoFin: bloque.parrafoFin,
    iniciosParrafos: real && bloque.duracionesParrafos !== null ? iniciosDeParrafos(bloque.duracionesParrafos) : null,
    bytes: bloque.bytes,
  };
}

export function construirLineaDeTiempo(plan: PlanLectura): LineaDeTiempo {
  const tramos: TramoBloque[] = [];
  const partes: ParteDeLinea[] = [];
  const cortes: number[] = [];
  let acumulado = 0;
  const secciones = [...plan.secciones].sort((a, b) => a.orden - b.orden);
  for (const seccion of secciones) {
    const bloques = [...seccion.bloques].sort((a, b) => a.orden - b.orden);
    if (bloques.length === 0) continue;
    const indice = partes.length;
    const inicioParte = acumulado;
    for (const bloque of bloques) {
      const tramo = tramoDe(bloque, indice, acumulado);
      tramos.push(tramo);
      acumulado = tramo.fin;
    }
    if (indice > 0) cortes.push(inicioParte);
    partes.push({ capituloId: seccion.capituloId, titulo: seccion.titulo, tipo: seccion.tipo, indice, inicio: inicioParte, fin: acumulado });
  }
  return { tramos, partes, cortes, duracionTotal: acumulado };
}

export function parrafoEnTramo(tramo: TramoBloque, segundoEnBloque: number): number {
  const inicios = tramo.iniciosParrafos;
  if (inicios === null || inicios.length === 0) return tramo.parrafoInicio;
  let indice = 0;
  for (let actual = 0; actual < inicios.length; actual++) {
    if ((inicios.at(actual) ?? 0) <= segundoEnBloque) indice = actual;
  }
  return Math.min(tramo.parrafoInicio + indice, tramo.parrafoFin);
}

function buscarTramo(linea: LineaDeTiempo, segundo: number): TramoBloque | undefined {
  const ultimo = linea.tramos.at(-1);
  if (ultimo === undefined) return undefined;
  if (segundo >= ultimo.fin) return ultimo;
  let inferior = 0;
  let superior = linea.tramos.length - 1;
  while (inferior < superior) {
    const medio = Math.floor((inferior + superior) / 2);
    const tramo = linea.tramos.at(medio);
    if (tramo !== undefined && tramo.fin <= segundo) inferior = medio + 1;
    else superior = medio;
  }
  return linea.tramos.at(inferior);
}

export function ubicar(linea: LineaDeTiempo, posicion: number): Ubicacion | null {
  const limitada = Math.max(0, Math.min(posicion, linea.duracionTotal));
  const tramo = buscarTramo(linea, limitada);
  const parte = tramo === undefined ? undefined : linea.partes.at(tramo.indiceParte);
  if (tramo === undefined || parte === undefined) return null;
  const segundoEnBloque = Math.max(0, Math.min(limitada - tramo.inicio, tramo.duracion));
  return {
    tramo, parte, segundoEnBloque, segundoEnParte: limitada - parte.inicio,
    parrafo: parrafoEnTramo(tramo, segundoEnBloque),
  };
}

export function ubicarEnBloque(linea: LineaDeTiempo, bloqueId: string, segundoEnBloque: number): Ubicacion | null {
  const tramo = linea.tramos.find((candidato) => candidato.bloqueId === bloqueId);
  if (tramo === undefined) return null;
  const segundo = Math.max(0, Math.min(segundoEnBloque, tramo.duracion));
  const parte = linea.partes.at(tramo.indiceParte);
  if (parte === undefined) return null;
  return {
    tramo, parte, segundoEnBloque: segundo, segundoEnParte: tramo.inicio + segundo - parte.inicio,
    parrafo: parrafoEnTramo(tramo, segundo),
  };
}

export function posicionGlobal(linea: LineaDeTiempo, bloqueId: string, segundoEnBloque: number): number | null {
  const tramo = linea.tramos.find((candidato) => candidato.bloqueId === bloqueId);
  if (tramo === undefined) return null;
  return tramo.inicio + Math.max(0, Math.min(segundoEnBloque, tramo.duracion));
}

export function inicioDeParrafo(linea: LineaDeTiempo, capituloId: string, parrafo: number): number | null {
  const tramo = linea.tramos.find((candidato) => candidato.capituloId === capituloId
    && parrafo >= candidato.parrafoInicio && parrafo <= candidato.parrafoFin);
  if (tramo === undefined) return null;
  const relativo = parrafo - tramo.parrafoInicio;
  const inicioEnBloque = tramo.iniciosParrafos?.at(relativo) ?? 0;
  return tramo.inicio + Math.min(inicioEnBloque, tramo.duracion);
}

export function ubicarAvance(
  linea: LineaDeTiempo, avance: { capituloId: string; parrafo: number; segundo: number },
): number | null {
  const parte = linea.partes.find((candidato) => candidato.capituloId === avance.capituloId);
  if (parte === undefined) return null;
  const inicioParrafo = inicioDeParrafo(linea, avance.capituloId, avance.parrafo);
  const tramo = linea.tramos.find((candidato) => candidato.capituloId === avance.capituloId
    && avance.parrafo >= candidato.parrafoInicio && avance.parrafo <= candidato.parrafoFin);
  if (tramo === undefined) return Math.min(parte.inicio + avance.segundo, parte.fin);
  if (!tramo.real || inicioParrafo === null) return tramo.inicio;
  const deseado = parte.inicio + avance.segundo;
  const dentro = deseado >= inicioParrafo && deseado < tramo.fin;
  return dentro ? deseado : inicioParrafo;
}

function claseDeEstado(estado: EstadoBloque): ClaseDeTramo {
  if (estado === "listo") return "listo";
  if (estado === "en-cola" || estado === "generando") return "generando";
  return "sin-generar";
}

export function segmentosDeBarra(linea: LineaDeTiempo, posicion: number): SegmentoDeBarra[] {
  const segmentos: SegmentoDeBarra[] = [];
  for (const tramo of linea.tramos) {
    const clase = claseDeEstado(tramo.estado);
    const estimado = !tramo.real;
    if (clase === "listo" && posicion > tramo.inicio) {
      const corte = Math.min(posicion, tramo.fin);
      segmentos.push({ inicio: tramo.inicio, fin: corte, clase: "reproducido", estimado });
      if (corte < tramo.fin) segmentos.push({ inicio: corte, fin: tramo.fin, clase, estimado });
    } else {
      segmentos.push({ inicio: tramo.inicio, fin: tramo.fin, clase, estimado });
    }
  }
  return segmentos;
}

export interface TramoContinuo {
  inicio: number;
  fin: number;
  clase: "reproducido" | "listo";
}

export function tramosContinuos(segmentos: readonly SegmentoDeBarra[]): TramoContinuo[] {
  const resultado: TramoContinuo[] = [];
  for (const segmento of segmentos) {
    if (segmento.clase !== "reproducido" && segmento.clase !== "listo") continue;
    if (segmento.fin <= segmento.inicio) continue;
    const anterior = resultado.at(-1);
    if (anterior?.clase === segmento.clase && anterior.fin === segmento.inicio) {
      anterior.fin = segmento.fin;
    } else {
      resultado.push({ inicio: segmento.inicio, fin: segmento.fin, clase: segmento.clase });
    }
  }
  return resultado;
}

export function duracionEstimada(linea: LineaDeTiempo): boolean {
  return linea.tramos.some((tramo) => !tramo.real);
}

export function tramoSiguiente(linea: LineaDeTiempo, bloqueId: string): TramoBloque | undefined {
  const indice = linea.tramos.findIndex((tramo) => tramo.bloqueId === bloqueId);
  return indice < 0 ? undefined : linea.tramos.at(indice + 1);
}

export function hayBloquesPendientes(plan: PlanLectura): boolean {
  return plan.secciones.some((seccion) => seccion.bloques.some((bloque) => bloque.estado !== "listo"));
}

export function posicionDeToque(x: number, ancho: number, duracionTotal: number): number {
  if (ancho <= 0 || duracionTotal <= 0) return 0;
  return Math.max(0, Math.min(x / ancho, 1)) * duracionTotal;
}

export function formatearTiempo(segundos: number): string {
  const total = Math.max(0, Math.floor(segundos));
  const horas = Math.floor(total / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  const resto = (total % 60).toString().padStart(2, "0");
  return horas > 0 ? `${horas.toString()}:${minutos.toString().padStart(2, "0")}:${resto}` : `${minutos.toString()}:${resto}`;
}

export function describirTiempo(segundos: number): string {
  const total = Math.max(0, Math.round(segundos));
  const horas = Math.floor(total / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  if (horas > 0) return `${horas.toString()} h ${minutos.toString()} min`;
  return minutos > 0 ? `${minutos.toString()} min` : `${total.toString()} s`;
}
