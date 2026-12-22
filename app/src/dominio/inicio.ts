import type { Libro } from "@lector/contratos";
import { z } from "zod";
import { identificador } from "./validacion";
import { motivoPdfRechazado } from "./importacion";

export const estadoLocalLibro = z.object({
  libroId: identificador,
  favorito: z.boolean(),
  ultimaEscucha: z.iso.datetime().nullable(),
  progreso: z.number().min(0).max(1),
  terminado: z.boolean(),
});
export type EstadoLocalLibro = z.infer<typeof estadoLocalLibro>;

export interface LibroInicio {
  libro: Libro;
  favorito: boolean;
  ultimaEscucha: string | null;
  progreso: number;
  terminado: boolean;
}

export interface RepositorioInicio {
  listarInicio(): Promise<LibroInicio[]>;
  marcarFavorito(libroId: string, favorito: boolean): Promise<void>;
  registrarEscucha(libroId: string, progreso: number): Promise<void>;
  marcarLibroTerminado(libroId: string): Promise<void>;
}

export function estadoLocalInicial(libroId: string): EstadoLocalLibro {
  return { libroId, favorito: false, ultimaEscucha: null, progreso: 0, terminado: false };
}

export function aplicarEscucha(estado: EstadoLocalLibro, progreso: number, ahora: string): EstadoLocalLibro {
  const limitado = Math.min(1, Math.max(0, progreso));
  return { ...estado, progreso: limitado, ultimaEscucha: ahora, terminado: limitado >= 1 ? estado.terminado : false };
}

export function aplicarTerminado(estado: EstadoLocalLibro, ahora: string): EstadoLocalLibro {
  return { ...estado, progreso: 1, ultimaEscucha: ahora, terminado: true };
}

export function combinarInicio(libros: readonly Libro[], estados: readonly EstadoLocalLibro[]): LibroInicio[] {
  const porLibro = new Map(estados.map((estado) => [estado.libroId, estado]));
  return libros.map((libro) => {
    const estado = porLibro.get(libro.id) ?? estadoLocalInicial(libro.id);
    return { libro, favorito: estado.favorito, ultimaEscucha: estado.ultimaEscucha, progreso: estado.progreso, terminado: estado.terminado };
  });
}

export function estaEnEscucha(item: LibroInicio): boolean {
  return item.ultimaEscucha !== null && !item.terminado && item.libro.estado !== "con-error" && item.libro.estado !== "procesando";
}

export type ClaveSeccion = "escuchando" | "favoritos" | "todos";

export type FilaInicio =
  | { tipo: "seccion"; clave: string; titulo: string }
  | { tipo: "escuchando"; clave: string; item: LibroInicio }
  | { tipo: "par"; clave: string; items: readonly [LibroInicio, LibroInicio | null] };

const titulosSeccion: Record<ClaveSeccion, string> = {
  escuchando: "Escuchando ahora", favoritos: "Favoritos", todos: "Todos los libros",
};

function porCreacion(a: LibroInicio, b: LibroInicio): number {
  return b.libro.creado.localeCompare(a.libro.creado) || a.libro.id.localeCompare(b.libro.id);
}

function enPares(clave: ClaveSeccion, items: readonly LibroInicio[]): FilaInicio[] {
  const filas: FilaInicio[] = [];
  for (let indice = 0; indice < items.length; indice += 2) {
    const primero = items.at(indice);
    if (primero === undefined) continue;
    filas.push({ tipo: "par", clave: `${clave}-${primero.libro.id}`, items: [primero, items.at(indice + 1) ?? null] });
  }
  return filas;
}

export function construirFilasInicio(items: readonly LibroInicio[]): FilaInicio[] {
  const escuchando = items.filter(estaEnEscucha)
    .sort((a, b) => (b.ultimaEscucha ?? "").localeCompare(a.ultimaEscucha ?? "") || porCreacion(a, b));
  const favoritos = items.filter((item) => item.favorito).sort(porCreacion);
  const todos = [...items].sort(porCreacion);
  const filas: FilaInicio[] = [];
  if (escuchando.length > 0) {
    filas.push({ tipo: "seccion", clave: "seccion-escuchando", titulo: titulosSeccion.escuchando });
    for (const item of escuchando) filas.push({ tipo: "escuchando", clave: `escuchando-${item.libro.id}`, item });
  }
  if (favoritos.length > 0) {
    filas.push({ tipo: "seccion", clave: "seccion-favoritos", titulo: titulosSeccion.favoritos }, ...enPares("favoritos", favoritos));
  }
  if (todos.length > 0) {
    filas.push({ tipo: "seccion", clave: "seccion-todos", titulo: titulosSeccion.todos }, ...enPares("todos", todos));
  }
  return filas;
}

export type AccionToque = { tipo: "abrir" } | { tipo: "aviso"; mensaje: string };

export function accionAlTocar(libro: Libro): AccionToque {
  if (libro.estado === "procesando") {
    return { tipo: "aviso", mensaje: "El PC todavía está preparando este libro. Actualiza la biblioteca en unos minutos." };
  }
  if (libro.estado === "con-error") return { tipo: "aviso", mensaje: motivoPdfRechazado(libro.motivoError) };
  return { tipo: "abrir" };
}

export function porcentajeProgreso(progreso: number): number {
  return Math.round(Math.min(1, Math.max(0, progreso)) * 100);
}

export function estadisticasDeInicio(items: readonly LibroInicio[]) {
  return {
    librosTerminados: items.filter((item) => item.terminado).length,
    librosEnEscucha: items.filter(estaEnEscucha).length,
  };
}

export function etiquetaProgreso(progreso: number, escuchado: boolean): string {
  if (!escuchado) return "Nuevo";
  return `${porcentajeProgreso(progreso).toString()} %`;
}
