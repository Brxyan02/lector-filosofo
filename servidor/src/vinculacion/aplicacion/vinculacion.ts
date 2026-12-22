import type { RespuestaVinculacion, SolicitudVinculacion } from "@lector/contratos";
import { ErrorDeNegocio } from "../../nucleo/index.ts";
import {
  estaBloqueada,
  intentosParaNuevoCodigo,
  LIMITE_DISPOSITIVOS,
  SIN_FALLOS,
  VIGENCIA_CODIGO,
  type DispositivoVinculado,
} from "../dominio/vinculacion.ts";
import type { DependenciasVinculacion } from "./puertos.ts";

function bloqueo(): ErrorDeNegocio {
  return new ErrorDeNegocio(429, "vinculacion-bloqueada", "Vinculación bloqueada");
}

function codigoInvalido(): ErrorDeNegocio {
  return new ErrorDeNegocio(403, "codigo-invalido", "Código de vinculación inválido");
}

export function generarCodigo({ repositorio, criptografia, reloj }: DependenciasVinculacion): string {
  return repositorio.enEscritura(() => {
    const ahora = reloj();
    const { intentos } = repositorio.leerEstado();
    if (estaBloqueada(intentos, ahora)) throw bloqueo();

    const codigo = criptografia.generarCodigo();
    const sal = criptografia.generarSal();
    repositorio.guardarEstado({
      codigo: { huella: criptografia.huellaDeCodigo(codigo, sal), sal, caduca: ahora + VIGENCIA_CODIGO },
      intentos: intentosParaNuevoCodigo(intentos),
    });
    return codigo;
  });
}

export function vincularDispositivo(
  { repositorio, criptografia, reloj }: DependenciasVinculacion,
  solicitud: SolicitudVinculacion,
): RespuestaVinculacion {
  const resultado = repositorio.enEscritura(() => {
    const ahora = reloj();
    const { codigo, intentos } = repositorio.leerEstado();
    if (estaBloqueada(intentos, ahora)) return bloqueo();
    if (codigo === null) return codigoInvalido();
    if (ahora >= codigo.caduca) {
      repositorio.guardarEstado({ codigo: null, intentos });
      return codigoInvalido();
    }

    const huella = criptografia.huellaDeCodigo(solicitud.codigo, codigo.sal);
    if (!criptografia.huellasIguales(huella, codigo.huella)) {
      const nuevosIntentos = { fallos: intentos.fallos + 1, ultimoFallo: ahora };
      const bloqueada = estaBloqueada(nuevosIntentos, ahora);
      repositorio.guardarEstado({ codigo: bloqueada ? null : codigo, intentos: nuevosIntentos });
      return bloqueada ? bloqueo() : codigoInvalido();
    }

    if (repositorio.listarDispositivos().length >= LIMITE_DISPOSITIVOS) {
      repositorio.guardarEstado({ codigo, intentos: SIN_FALLOS });
      return new ErrorDeNegocio(409, "limite-dispositivos", "Revoca un dispositivo antes de vincular otro");
    }

    const dispositivoId = criptografia.generarId();
    const credencial = criptografia.generarCredencial();
    repositorio.guardarDispositivo(
      { id: dispositivoId, nombre: solicitud.nombre, vinculado: new Date(ahora).toISOString() },
      criptografia.huellaDeCredencial(credencial),
    );
    repositorio.guardarEstado({ codigo: null, intentos: SIN_FALLOS });
    return { dispositivoId, credencial };
  });

  if (resultado instanceof ErrorDeNegocio) throw resultado;
  return resultado;
}

export function listarDispositivos({ repositorio }: DependenciasVinculacion): DispositivoVinculado[] {
  return repositorio.listarDispositivos();
}

export function revocarDispositivo({ repositorio }: DependenciasVinculacion, id: string): boolean {
  return repositorio.enEscritura(() => repositorio.revocarDispositivo(id));
}

export function verificarCredencial(
  { repositorio, criptografia }: DependenciasVinculacion,
  credencial: string,
): boolean {
  const huella = criptografia.huellaDeCredencial(credencial);
  let valida = false;
  for (const registrada of repositorio.listarHuellas()) {
    valida = criptografia.huellasIguales(huella, registrada) || valida;
  }
  return valida;
}
