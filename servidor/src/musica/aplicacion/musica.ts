import type { Cancion } from "@lector/contratos";
import { detectarFormato, FalloMusica, MAXIMO_BYTES, nombreMostrado } from "../dominio/cancion.ts";
import { crearCola } from "./cola.ts";

export interface Preparado {
  readonly duracion: number;
  readonly bytes: number;
}

export interface Repositorio {
  guardar(cancion: Cancion, creado: string): void;
  buscar(id: string): Cancion | undefined;
  listar(): Cancion[];
  borrar(id: string): boolean;
}

export interface Almacen {
  descartar(id: string): Promise<void>;
}

export interface Preparador {
  preparar(audio: Uint8Array, id: string): Promise<Preparado>;
}

export interface Puertos {
  readonly repositorio: Repositorio;
  readonly almacen: Almacen;
  readonly preparador: Preparador;
  readonly generarId: () => string;
  readonly ahora: () => Date;
}

const PREPARACIONES_SIMULTANEAS = 1;
const PREPARACIONES_EN_ESPERA = 2;

export function crearMusica({ repositorio, almacen, preparador, generarId, ahora }: Puertos) {
  const cola = crearCola(PREPARACIONES_SIMULTANEAS, PREPARACIONES_EN_ESPERA);

  return {
    async subir(nombreArchivo: string, audio: Uint8Array): Promise<Cancion> {
      if (audio.length === 0) throw new FalloMusica("vacio");
      if (audio.length > MAXIMO_BYTES) throw new FalloMusica("grande");
      if (detectarFormato(audio) === undefined) throw new FalloMusica("tipo");
      const id = generarId();
      const { duracion, bytes } = await cola.ejecutar(() => preparador.preparar(audio, id));
      const cancion: Cancion = { id, nombre: nombreMostrado(nombreArchivo), duracion, bytes };
      try {
        repositorio.guardar(cancion, ahora().toISOString());
      } catch (error) {
        await almacen.descartar(id);
        throw error;
      }
      return cancion;
    },
    listar: (): Cancion[] => repositorio.listar(),
    buscar: (id: string): Cancion | undefined => repositorio.buscar(id),
    async borrar(id: string): Promise<boolean> {
      if (!repositorio.borrar(id)) return false;
      await almacen.descartar(id);
      return true;
    },
  };
}

export type Musica = ReturnType<typeof crearMusica>;
