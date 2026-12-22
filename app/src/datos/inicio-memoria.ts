import { libro as esquemaLibro, type Libro } from "@lector/contratos";
import {
  aplicarEscucha, aplicarTerminado, combinarInicio, estadisticasDeInicio, estadoLocalInicial, type EstadoLocalLibro, type RepositorioInicio,
} from "../dominio/inicio";
import { NOMBRE_PERFIL_POR_DEFECTO, nombrePerfil, type Perfil, type RepositorioPerfil } from "../dominio/perfil";
import { identificador } from "../dominio/validacion";

export function crearRepositorioInicioMemoria(
  listarLibros: () => Promise<Libro[]>, reloj: () => Date = () => new Date(),
): RepositorioInicio & RepositorioPerfil {
  const estados = new Map<string, EstadoLocalLibro>();
  const perfil: Perfil = { nombre: NOMBRE_PERFIL_POR_DEFECTO, foto: null };
  let segundosEscuchados = 0;
  const estadoDe = (libroId: string) => estados.get(identificador.parse(libroId)) ?? estadoLocalInicial(libroId);
  const ahora = () => reloj().toISOString();

  async function existente(libroId: string) {
    const libros = await listarLibros();
    if (!libros.some((libro) => libro.id === libroId)) throw new Error("El libro no está en la biblioteca.");
  }

  async function listarInicio() {
    const libros = (await listarLibros()).map((libro) => esquemaLibro.parse(libro));
    return combinarInicio(libros, libros.map((libro) => estadoDe(libro.id)));
  }

  return {
    listarInicio,
    async marcarFavorito(libroId, favorito) {
      await existente(libroId);
      estados.set(libroId, { ...estadoDe(libroId), favorito });
    },
    async registrarEscucha(libroId, progreso) {
      await existente(libroId);
      estados.set(libroId, aplicarEscucha(estadoDe(libroId), progreso, ahora()));
    },
    async marcarLibroTerminado(libroId) {
      await existente(libroId);
      estados.set(libroId, aplicarTerminado(estadoDe(libroId), ahora()));
    },
    obtenerPerfil: () => Promise.resolve({ ...perfil }),
    async guardarNombre(nombre) {
      perfil.nombre = nombrePerfil.parse(nombre);
      await Promise.resolve();
    },
    guardarFoto(foto) {
      perfil.foto = foto;
      return Promise.resolve();
    },
    async obtenerEstadisticas() {
      return { segundosEscuchados, ...estadisticasDeInicio(await listarInicio()) };
    },
    registrarTiempoEscuchado(segundos) {
      if (!Number.isFinite(segundos) || segundos < 0) return Promise.reject(new Error("El tiempo escuchado no es válido."));
      segundosEscuchados += segundos;
      return Promise.resolve();
    },
  };
}
