import { fetch as transporte } from "expo/fetch";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { crearClienteApi, type ClienteApi } from "../api";
import { almacenSeguro } from "../datos/almacen-seguro";
import { abrirDatos } from "../datos/sqlite";
import type { RepositorioBiblioteca } from "../dominio/biblioteca";
import type { RepositorioBloques } from "../dominio/descargas-bloques";
import { crearConexion, type EstadoConexion, type Preferencias, type VinculacionGuardada } from "../dominio/conexion";
import type { RepositorioInicio } from "../dominio/inicio";
import type { RepositorioMusica } from "../dominio/musica";
import type { RepositorioPerfil } from "../dominio/perfil";
import type { RepositorioPreferenciasReproduccion } from "../dominio/reproductor";
import type { RepositorioSonido } from "../dominio/sonido";
import type { PreferenciaTema } from "../dominio/tema";

let inicio: ReturnType<typeof prepararAplicacion> | undefined;

async function prepararAplicacion() {
  const datos = await abrirDatos();
  const conexion = crearConexion(datos, almacenSeguro,
    (direccion, solicitud) => crearClienteApi({ direccion, transporte }).vincular(solicitud));
  return { datos, conexion };
}

function iniciar() {
  inicio ??= prepararAplicacion().catch((error: unknown) => {
    inicio = undefined;
    throw error;
  });
  return inicio;
}

interface Aplicacion {
  biblioteca: RepositorioBiblioteca;
  bloques: RepositorioBloques;
  inicio: RepositorioInicio;
  perfil: RepositorioPerfil;
  sonido: RepositorioSonido;
  musica: RepositorioMusica;
  api: ClienteApi | null;
  vinculado: boolean;
  preferencias: Preferencias;
  preferenciasReproduccion: RepositorioPreferenciasReproduccion;
  vincular(direccion: string, codigo: string, nombre: string): Promise<void>;
  desvincular(): Promise<void>;
  elegirTema(tema: PreferenciaTema): Promise<void>;
  elegirVoz(vozId: string | null): Promise<void>;
}

type InicioAplicacion =
  | { estado: "cargando" }
  | { estado: "error"; reintentar: () => void }
  | ({ estado: "lista" } & Aplicacion);

type Servicios = Awaited<ReturnType<typeof iniciar>>;

const ContextoAplicacion = createContext<InicioAplicacion | null>(null);

export function ProveedorAplicacion({ children }: { children: ReactNode }) {
  const [intento, cambiarIntento] = useState(0);
  const [carga, cambiarCarga] = useState<
    { estado: "cargando" | "error" } | { estado: "lista"; servicios: Servicios; conexion: EstadoConexion; preferencias: Preferencias }
  >({ estado: "cargando" });
  useEffect(() => {
    let vigente = true;
    void iniciar().then(async (servicios) => {
      const conexion = await servicios.conexion.leer();
      const preferencias = await servicios.datos.obtenerPreferencias();
      if (vigente) cambiarCarga({ estado: "lista", servicios, conexion, preferencias });
    }).catch(() => {
      if (vigente) cambiarCarga({ estado: "error" });
    });
    return () => { vigente = false; };
  }, [intento]);

  const servicios = carga.estado === "lista" ? carga.servicios : undefined;
  const guardada = carga.estado === "lista" && carga.conexion.vinculado ? carga.conexion.vinculacion : undefined;
  const actualizarConexion = useCallback((conexion: EstadoConexion) => {
    cambiarCarga((anterior) => anterior.estado === "lista" ? {
      ...anterior, conexion, preferencias: { ...anterior.preferencias, direccion: conexion.direccion },
    } : anterior);
  }, []);
  const invalidar = useCallback(async (vinculacion: VinculacionGuardada) => {
    if (servicios) actualizarConexion(await servicios.conexion.invalidar(vinculacion));
  }, [actualizarConexion, servicios]);
  const api = useMemo(() => guardada === undefined ? null : crearClienteApi({
    direccion: guardada.direccion, credencial: guardada.credencial, transporte,
    alNoVinculado: () => invalidar(guardada),
  }), [guardada, invalidar]);
  const reintentar = () => {
    cambiarCarga({ estado: "cargando" });
    cambiarIntento((valor) => valor + 1);
  };

  const valor: InicioAplicacion = carga.estado === "lista" ? {
    estado: "lista",
    biblioteca: carga.servicios.datos,
    bloques: carga.servicios.datos,
    inicio: carga.servicios.datos,
    perfil: carga.servicios.datos,
    sonido: carga.servicios.datos,
    musica: carga.servicios.datos,
    preferencias: carga.preferencias,
    preferenciasReproduccion: carga.servicios.datos,
    vinculado: carga.conexion.vinculado,
    api,
    async vincular(direccion, codigo, nombre) {
      actualizarConexion(await carga.servicios.conexion.vincular(direccion, { codigo, nombre }));
    },
    async desvincular() {
      actualizarConexion(await carga.servicios.conexion.desvincular());
    },
    async elegirTema(tema) {
      await carga.servicios.datos.guardarTema(tema);
      cambiarCarga((anterior) => anterior.estado === "lista" ? { ...anterior, preferencias: { ...anterior.preferencias, tema } } : anterior);
    },
    async elegirVoz(vozId) {
      await carga.servicios.datos.guardarVoz(vozId);
      cambiarCarga((anterior) => anterior.estado === "lista" ? { ...anterior, preferencias: { ...anterior.preferencias, vozId } } : anterior);
    },
  } : carga.estado === "error" ? { estado: "error", reintentar } : { estado: "cargando" };

  return <ContextoAplicacion value={valor}>{children}</ContextoAplicacion>;
}

export function usarAplicacion(): InicioAplicacion {
  const aplicacion = use(ContextoAplicacion);
  if (aplicacion === null) throw new Error("Falta instalar el proveedor de la aplicación.");
  return aplicacion;
}
