import type { ClienteApi } from "../api";
import type { CapituloLocal, RepositorioBiblioteca } from "../dominio/biblioteca";
import type { AudioLocal } from "../dominio/reproductor";

type ConsultaCapitulos = Pick<ClienteApi, "listarCapitulos">;

async function recuperarCapitulos(libroId: string, biblioteca: RepositorioBiblioteca, api: ConsultaCapitulos | null) {
  const locales = await biblioteca.listarCapitulos(libroId);
  if (api === null || (locales.length > 0 && !locales.some((capitulo) => capitulo.estadoNarracion === "terminado" && capitulo.parrafos.length === 0))) {
    return locales;
  }
  const remotos = await api.listarCapitulos(libroId).catch(() => []);
  for (const remoto of remotos) {
    if (remoto.libroId !== libroId) continue;
    const local = await biblioteca.obtenerCapitulo(remoto.id);
    if (local === null) await biblioteca.guardarCapitulo({ ...remoto, estadoNarracion: null });
    else if (local.libroId === libroId && local.parrafos.length === 0 && remoto.parrafos.length > 0) {
      await biblioteca.guardarCapitulo({ ...local, parrafos: remoto.parrafos });
    }
  }
  return biblioteca.listarCapitulos(libroId);
}

export async function leerLibroParaReproducir(libroId: string, biblioteca: RepositorioBiblioteca, api: ConsultaCapitulos | null) {
  const [libro, avance] = await Promise.all([biblioteca.obtenerLibro(libroId), biblioteca.obtenerAvance(libroId)]);
  if (libro === null) return null;
  const locales = await recuperarCapitulos(libroId, biblioteca, api);
  const capitulos = locales.filter((capitulo) => capitulo.incluido || capitulo.id === avance?.capituloId);
  const inicial = elegirCapituloInicial(capitulos, avance?.capituloId);
  return { libro, avance, capitulos, capituloInicial: inicial?.id };
}

function elegirCapituloInicial(capitulos: readonly CapituloLocal[], id?: string) {
  return capitulos.find((capitulo) => capitulo.id === id)
    ?? capitulos.find((capitulo) => capitulo.estadoNarracion === "terminado")
    ?? capitulos.at(0);
}

export async function leerAudioGuardado(biblioteca: RepositorioBiblioteca, capituloId: string): Promise<AudioLocal | null> {
  const descargas = await biblioteca.listarDescargas(capituloId);
  for (const descarga of descargas) {
    if (descarga.estado === "guardada" && descarga.archivoLocal !== null && descarga.audio !== undefined) {
      return {
        uri: descarga.archivoLocal,
        duracion: descarga.audio.duracionTotal,
        duracionesParrafos: descarga.audio.duracionesParrafos,
      };
    }
  }
  return null;
}
