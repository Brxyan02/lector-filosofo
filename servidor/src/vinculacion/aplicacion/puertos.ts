import type {
  CodigoDeVinculacion,
  DispositivoVinculado,
  IntentosDeVinculacion,
} from "../dominio/vinculacion.ts";

export interface EstadoDeVinculacion {
  readonly codigo: CodigoDeVinculacion | null;
  readonly intentos: IntentosDeVinculacion;
}

export interface RepositorioDeVinculacion {
  enEscritura<T>(trabajo: () => T): T;
  leerEstado(): EstadoDeVinculacion;
  guardarEstado(estado: EstadoDeVinculacion): void;
  listarDispositivos(): DispositivoVinculado[];
  guardarDispositivo(dispositivo: DispositivoVinculado, huella: Uint8Array): void;
  listarHuellas(): Uint8Array[];
  revocarDispositivo(id: string): boolean;
}

export interface CriptografiaDeVinculacion {
  generarCodigo(): string;
  generarSal(): Uint8Array;
  generarId(): string;
  generarCredencial(): string;
  huellaDeCodigo(codigo: string, sal: Uint8Array): Uint8Array;
  huellaDeCredencial(credencial: string): Uint8Array;
  huellasIguales(primera: Uint8Array, segunda: Uint8Array): boolean;
}

export type Reloj = () => number;

export interface DependenciasVinculacion {
  readonly repositorio: RepositorioDeVinculacion;
  readonly criptografia: CriptografiaDeVinculacion;
  readonly reloj: Reloj;
}
