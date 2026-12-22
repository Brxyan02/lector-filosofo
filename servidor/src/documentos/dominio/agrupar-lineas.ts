import type { LineaCruda } from "./documento.ts";

export interface Fragmento {
  readonly texto: string;
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly tamano: number;
}

const TOLERANCIA_VERTICAL = 1.5;

function componerLinea(fragmentos: Fragmento[], pagina: number, y: number): LineaCruda {
  let texto = "";
  let finAnterior = Number.NEGATIVE_INFINITY;
  let tamano = 0;
  for (const fragmento of fragmentos.sort((a, b) => a.x - b.x)) {
    if (texto && fragmento.x - finAnterior > fragmento.tamano * 0.12 &&
      !/\s$/u.test(texto) && !/^\s/u.test(fragmento.texto)) texto += " ";
    texto += fragmento.texto;
    finAnterior = fragmento.x + fragmento.ancho;
    if (fragmento.texto.trim()) tamano = Math.max(tamano, fragmento.tamano);
  }
  return { texto: texto.trim(), pagina, y, tamano };
}

export function agruparLineas(fragmentos: Fragmento[], pagina: number): LineaCruda[] {
  fragmentos.sort((a, b) => a.y - b.y);
  const lineas: LineaCruda[] = [];
  let grupo: Fragmento[] = [];
  let y = fragmentos[0]?.y ?? 0;
  for (const fragmento of fragmentos) {
    if (fragmento.y - y > TOLERANCIA_VERTICAL) {
      lineas.push(componerLinea(grupo, pagina, y));
      grupo = [];
      y = fragmento.y;
    }
    grupo.push(fragmento);
  }
  if (grupo.length) lineas.push(componerLinea(grupo, pagina, y));
  return lineas.filter((linea) => linea.texto !== "");
}
