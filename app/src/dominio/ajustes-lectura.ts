import type { AjustesLectura } from "@lector/contratos";

type ClaveInterruptor = Exclude<keyof AjustesLectura, "adelanto">;

export const tiposDeParte: readonly { clave: ClaveInterruptor; etiqueta: string }[] = [
  { clave: "leerPrefacio", etiqueta: "Prefacio" },
  { clave: "leerPrologo", etiqueta: "Prólogo" },
  { clave: "leerIntroduccion", etiqueta: "Introducción" },
  { clave: "leerNotas", etiqueta: "Notas" },
  { clave: "leerAgradecimientos", etiqueta: "Agradecimientos" },
  { clave: "leerOtros", etiqueta: "Otros" },
];

export const adelantoMinimo = 0;
export const adelantoMaximo = 10;

export function cambiarInterruptor(ajustes: AjustesLectura, clave: ClaveInterruptor, valor: boolean): AjustesLectura {
  return { ...ajustes, [clave]: valor };
}

export function cambiarAdelanto(ajustes: AjustesLectura, diferencia: number): AjustesLectura {
  const adelanto = Math.min(adelantoMaximo, Math.max(adelantoMinimo, ajustes.adelanto + diferencia));
  return { ...ajustes, adelanto };
}
