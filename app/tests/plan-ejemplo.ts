import type { Bloque, PlanLectura } from "@lector/contratos";

export function bloque(id: string, capituloId: string, orden: number, extra: Partial<Bloque> = {}): Bloque {
  return {
    id, capituloId, orden, parrafoInicio: 0, parrafoFin: 1, caracteres: 100, estado: "pendiente", duracionEstimada: 100,
    duracion: null, duracionesParrafos: null, bytes: null, motivoFallo: null, ...extra,
  };
}

const listo = { estado: "listo" as const, duracion: 60, duracionesParrafos: [30.8, 29.2], bytes: 500 };

export function planDeEjemplo(): PlanLectura {
  return {
    libroId: "l1", vozId: "v1", duracionEstimadaTotal: 0, duracionListaTotal: 0,
    secciones: [
      { capituloId: "c1", titulo: "Uno", tipo: "contenido", orden: 0, bloques: [
        bloque("b1", "c1", 0, listo), bloque("b2", "c1", 1, { ...listo, parrafoInicio: 2, parrafoFin: 3, duracion: 40, duracionesParrafos: [20, 20] }),
      ] },
      { capituloId: "c2", titulo: "Dos", tipo: "contenido", orden: 1, bloques: [bloque("b3", "c2", 0, { estado: "generando" })] },
      { capituloId: "c3", titulo: "Tres", tipo: "contenido", orden: 2, bloques: [bloque("b4", "c3", 0, { duracionEstimada: 50 })] },
    ],
  };
}
