import type { AjustesLectura, TipoCapitulo } from "@lector/contratos";

export const caracteresPorBloque = 9000;
export const caracteresPorSegundo = 15;

export interface ParrafoMedido {
  orden: number;
  caracteres: number;
}

export interface RangoBloque {
  orden: number;
  parrafoInicio: number;
  parrafoFin: number;
  caracteres: number;
}

export interface UbicacionBloque {
  id: string;
  capituloId: string;
  capituloOrden: number;
  parrafoInicio: number;
  parrafoFin: number;
}

export interface PuntoDeEscucha {
  capituloId: string;
  capituloOrden: number;
  parrafo: number;
}

export function duracionEstimada(caracteres: number) {
  return caracteres / caracteresPorSegundo;
}

export function dividirEnBloques(parrafos: readonly ParrafoMedido[], limite = caracteresPorBloque): RangoBloque[] {
  const bloques: RangoBloque[] = [];
  let actual: RangoBloque | undefined;
  for (const { orden, caracteres } of parrafos) {
    if (actual && actual.caracteres + caracteres <= limite) {
      actual.parrafoFin = orden;
      actual.caracteres += caracteres;
      continue;
    }
    actual = { orden: bloques.length, parrafoInicio: orden, parrafoFin: orden, caracteres };
    bloques.push(actual);
  }
  return bloques;
}

export function tiposLegibles(ajustes: AjustesLectura): TipoCapitulo[] {
  const opcionales: [boolean, TipoCapitulo][] = [
    [ajustes.leerPrefacio, "prefacio"],
    [ajustes.leerPrologo, "prologo"],
    [ajustes.leerIntroduccion, "introduccion"],
    [ajustes.leerNotas, "nota"],
    [ajustes.leerAgradecimientos, "agradecimientos"],
    [ajustes.leerOtros, "otro"],
  ];
  return ["contenido", ...opcionales.filter(([activo]) => activo).map(([, tipo]) => tipo)];
}

export function elegirVentana(
  bloques: readonly UbicacionBloque[],
  punto: PuntoDeEscucha,
  adelanto: number,
): string[] {
  let inicio = bloques.findIndex(b => b.capituloId === punto.capituloId && b.parrafoFin >= punto.parrafo);
  if (inicio < 0) inicio = bloques.findLastIndex(b => b.capituloId === punto.capituloId);
  if (inicio < 0) inicio = bloques.findIndex(b => b.capituloOrden > punto.capituloOrden);
  if (inicio < 0) return [];
  return bloques.slice(inicio, inicio + 1 + adelanto).map(b => b.id);
}
