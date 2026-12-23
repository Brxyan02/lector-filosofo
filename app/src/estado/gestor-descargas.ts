import type { ClienteApi } from "../api";
import { archivosBloques } from "../datos/archivos-bloques";
import { crearGestorDescargasBloques, type GestorDescargasBloques, type RepositorioBloques } from "../dominio/descargas-bloques";

const gestores = new WeakMap<ClienteApi, GestorDescargasBloques>();
let sinConexion: GestorDescargasBloques | undefined;

export function gestorDeDescargas(api: ClienteApi | null, bloques: RepositorioBloques): GestorDescargasBloques {
  if (api === null) {
    sinConexion ??= crearGestorDescargasBloques({ api: null, archivos: archivosBloques, repositorio: bloques });
    return sinConexion;
  }
  const existente = gestores.get(api);
  if (existente !== undefined) return existente;
  const nuevo = crearGestorDescargasBloques({ api, archivos: archivosBloques, repositorio: bloques });
  gestores.set(api, nuevo);
  return nuevo;
}

export async function descargarAudioDelLibro(
  api: ClienteApi, bloques: RepositorioBloques, libroId: string,
): Promise<{ listos: number }> {
  const plan = await api.planLectura(libroId);
  await bloques.guardarPlan(plan);
  const todos = plan.secciones.flatMap((seccion) => seccion.bloques);
  const listos = todos.filter(({ estado }) => estado === "listo").length;
  if (listos > 0) void gestorDeDescargas(api, bloques).descargarTodo(libroId, todos).catch(() => undefined);
  return { listos };
}
