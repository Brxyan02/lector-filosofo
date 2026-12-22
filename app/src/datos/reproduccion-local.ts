import type { PlanLectura } from "@lector/contratos";
import type { ClienteApi } from "../api";
import type { RepositorioBiblioteca } from "../dominio/biblioteca";
import type { RepositorioBloques } from "../dominio/descargas-bloques";
import type { ParteDeTexto } from "../dominio/reproductor";

type ConsultaLectura = Pick<ClienteApi, "planLectura" | "listarCapitulos">;

async function obtenerPlan(libroId: string, bloques: RepositorioBloques, api: ConsultaLectura | null): Promise<PlanLectura | null> {
  if (api !== null) {
    try {
      const plan = await api.planLectura(libroId);
      await bloques.guardarPlan(plan);
      return plan;
    } catch {
      return bloques.obtenerPlan(libroId);
    }
  }
  return bloques.obtenerPlan(libroId);
}

async function obtenerTextos(
  libroId: string, plan: PlanLectura, biblioteca: RepositorioBiblioteca, api: ConsultaLectura | null,
): Promise<ParteDeTexto[]> {
  const necesarias = new Set(plan.secciones.map((seccion) => seccion.capituloId));
  let locales = await biblioteca.listarCapitulos(libroId);
  const faltan = [...necesarias].some((id) => (locales.find((capitulo) => capitulo.id === id)?.parrafos.length ?? 0) === 0);
  if (faltan && api !== null) {
    const remotos = await api.listarCapitulos(libroId).catch(() => []);
    for (const remoto of remotos) {
      if (remoto.libroId === libroId) await biblioteca.guardarMetadatosCapitulo(remoto);
    }
    locales = await biblioteca.listarCapitulos(libroId);
  }
  return locales.filter((capitulo) => necesarias.has(capitulo.id))
    .map((capitulo) => ({ id: capitulo.id, titulo: capitulo.titulo, parrafos: capitulo.parrafos }));
}

export async function leerLibroParaReproducir(
  libroId: string, biblioteca: RepositorioBiblioteca & RepositorioBloques, api: ConsultaLectura | null,
) {
  const [libro, avance] = await Promise.all([biblioteca.obtenerLibro(libroId), biblioteca.obtenerAvance(libroId)]);
  if (libro === null) return null;
  const plan = await obtenerPlan(libroId, biblioteca, api);
  if (plan === null) return { libro, avance, plan: null, partes: [] };
  const partes = await obtenerTextos(libroId, plan, biblioteca, api);
  return { libro, avance, plan, partes };
}
