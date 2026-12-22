const MINUTO = 60_000;
export const VIGENCIA_CODIGO = 5 * MINUTO;
export const LIMITE_DISPOSITIVOS = 3;
const LIMITE_INTENTOS = 5;
const DURACION_BLOQUEO = 15 * MINUTO;

export interface CodigoDeVinculacion {
  readonly huella: Uint8Array;
  readonly sal: Uint8Array;
  readonly caduca: number;
}

export interface IntentosDeVinculacion {
  readonly fallos: number;
  readonly ultimoFallo: number | null;
}

export const SIN_FALLOS: IntentosDeVinculacion = { fallos: 0, ultimoFallo: null };

export function estaBloqueada(intentos: IntentosDeVinculacion, ahora: number): boolean {
  return intentos.fallos >= LIMITE_INTENTOS
    && intentos.ultimoFallo !== null
    && ahora < intentos.ultimoFallo + DURACION_BLOQUEO;
}

export function intentosParaNuevoCodigo(
  intentos: IntentosDeVinculacion,
): IntentosDeVinculacion {
  return intentos.fallos >= LIMITE_INTENTOS ? SIN_FALLOS : intentos;
}

export interface DispositivoVinculado {
  readonly id: string;
  readonly nombre: string;
  readonly vinculado: string;
}
