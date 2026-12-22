import { useEffect, useState } from "react";
import type { ClienteApi } from "../api";
import { almacenPortadas } from "../datos/almacen-portadas";
import { crearServicioPortadas, type ServicioPortadas } from "../dominio/portadas";
import { usarAplicacion } from "./aplicacion";

const sinConexion = crearServicioPortadas(null, almacenPortadas);
const servicios = new WeakMap<ClienteApi, ServicioPortadas>();

export function servicioPortadas(api: ClienteApi | null): ServicioPortadas {
  if (api === null) return sinConexion;
  const existente = servicios.get(api);
  if (existente !== undefined) return existente;
  const nuevo = crearServicioPortadas(api, almacenPortadas);
  servicios.set(api, nuevo);
  return nuevo;
}

export function usarPortada(libroId: string): string | null {
  const aplicacion = usarAplicacion();
  const api = aplicacion.estado === "lista" ? aplicacion.api : null;
  const [uri, cambiarUri] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    void servicioPortadas(api).obtener(libroId).then((resultado) => {
      if (vigente) cambiarUri(resultado);
    });
    return () => { vigente = false; };
  }, [api, libroId]);
  return uri;
}
