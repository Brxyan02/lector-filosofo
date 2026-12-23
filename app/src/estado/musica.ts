import type { ClienteApi } from "../api";
import { archivosCanciones } from "../datos/archivos-canciones";
import { crearGestorDeCanciones, crearServicioDeMusica, type RepositorioMusica, type ServicioDeMusica } from "../dominio/musica";

const servicios = new WeakMap<ClienteApi, ServicioDeMusica>();
let sinConexion: ServicioDeMusica | undefined;
let repositorioSinConexion: RepositorioMusica | undefined;

export function servicioDeMusica(api: ClienteApi | null, repositorio: RepositorioMusica): ServicioDeMusica {
  if (api === null) {
    if (sinConexion === undefined || repositorioSinConexion !== repositorio) {
      repositorioSinConexion = repositorio;
      sinConexion = crearServicioDeMusica({ repositorio, gestor: crearGestorDeCanciones({ api: null, archivos: archivosCanciones }), api: null });
    }
    return sinConexion;
  }
  const existente = servicios.get(api);
  if (existente !== undefined) return existente;
  const nuevo = crearServicioDeMusica({ repositorio, gestor: crearGestorDeCanciones({ api, archivos: archivosCanciones }), api });
  servicios.set(api, nuevo);
  return nuevo;
}
