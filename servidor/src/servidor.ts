import Fastify from "fastify";
import { contextos as contextosPorDefecto } from "./contextos.ts";
import {
  abrirBase,
  aplicarMigraciones,
  cargarConfiguracion,
  instalarAutenticacion,
  instalarManejoDeErrores,
  instalarSoloRedLocal,
  type BaseDeDatos,
  type Configuracion,
  type Contexto,
} from "./nucleo/index.ts";

const CARPETA_MIGRACIONES = new URL("../migraciones/", import.meta.url).pathname;

export interface OpcionesServidor {
  readonly base?: BaseDeDatos;
  readonly configuracion?: Configuracion;
  readonly contextos?: readonly Contexto[];
}

export function crearServidor(opciones: OpcionesServidor = {}) {
  const configuracion = opciones.configuracion ?? cargarConfiguracion({});
  const base = opciones.base ?? abrirBase(":memory:");
  aplicarMigraciones(base, CARPETA_MIGRACIONES);
  const contextos = opciones.contextos ?? contextosPorDefecto;
  const dependencias = { base, configuracion };

  const servidor = Fastify({ logger: false, bodyLimit: 1024 * 1024 });
  instalarManejoDeErrores(servidor);
  instalarSoloRedLocal(servidor);
  instalarAutenticacion(
    servidor,
    contextos.flatMap((contexto) => contexto.crearVerificador?.(dependencias) ?? []),
    ["GET /salud", ...contextos.flatMap((contexto) => contexto.rutasPublicas ?? [])],
  );
  servidor.get("/salud", () => ({ estado: "activo" }));
  for (const contexto of contextos) contexto.registrar(servidor, dependencias);
  servidor.addHook("onClose", () => {
    if (opciones.base === undefined) base.close();
  });
  return servidor;
}
