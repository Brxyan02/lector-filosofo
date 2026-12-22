import { Switch, View } from "react-native";
import type { CapituloLocal, Descarga } from "@/dominio/biblioteca";
import { trabajoActivo } from "@/dominio/revision";
import { Boton, medidas, Tarjeta, Texto, usarTema } from "@/ui";

const etiquetaNarracion = {
  "en-cola": "En cola", "en-curso": "En curso", terminado: "Terminado", fallido: "Fallido", cancelado: "Cancelado",
};

function PanelTrabajo({ capitulo, bloqueado, alCancelar }: {
  capitulo: CapituloLocal; bloqueado: boolean; alCancelar: (id: string) => void;
}) {
  const trabajo = capitulo.trabajo;
  if (trabajo === undefined) {
    return <Texto variante="secundario">{capitulo.estadoNarracion === null ? "Sin narrar" : etiquetaNarracion[capitulo.estadoNarracion]}</Texto>;
  }
  return (
    <>
      <Texto>Trabajo de narración: {etiquetaNarracion[trabajo.estado]}</Texto>
      <Texto variante="secundario">{trabajo.parrafosHechos} de {trabajo.parrafosTotales} párrafos narrados</Texto>
      {trabajo.estado === "fallido" && (
        <Texto variante="error">{trabajo.motivoFallo ?? "No se pudo generar el audio."} Comprueba el PC y vuelve a narrar el capítulo.</Texto>
      )}
      {trabajoActivo(trabajo.estado) && <Boton etiqueta="Cancelar narración" accesibilidad={`Cancelar narración de ${capitulo.titulo}`}
        variante="peligro" deshabilitado={bloqueado} alPulsar={() => { alCancelar(trabajo.id); }} />}
    </>
  );
}

function ControlesDescarga({ descargas, titulo, bloqueado, sinServidor, enCurso, alDescargar, alBorrar }: {
  descargas: Descarga[]; titulo: string; bloqueado: boolean; sinServidor: boolean; enCurso: (id: string) => boolean;
  alDescargar: (id: string) => void; alBorrar: (id: string) => void;
}) {
  return descargas.map(({ narracionId, estado }) => {
    if (estado === "guardada") return (
      <View key={narracionId} style={{ gap: 6 }}>
        <Texto>Audio disponible sin conexión</Texto>
        <Boton etiqueta="Borrar descarga" accesibilidad={`Borrar descarga de ${titulo}`} variante="peligro"
          deshabilitado={bloqueado} alPulsar={() => { alBorrar(narracionId); }} />
      </View>
    );
    const enDescarga = enCurso(narracionId);
    const interrumpida = estado === "fallida" || estado === "descargando";
    const etiqueta = enDescarga ? "Guardando audio…" : interrumpida ? "Reintentar descarga" : "Descargar audio";
    return (
      <View key={narracionId} style={{ gap: 6 }}>
        {interrumpida && !enDescarga && <Texto variante="secundario">La descarga no se completó. Puedes reintentarla desde cero.</Texto>}
        <Boton etiqueta={etiqueta} accesibilidad={`${etiqueta}: ${titulo}`} variante="secundario"
          deshabilitado={bloqueado || sinServidor || enDescarga} alPulsar={() => { alDescargar(narracionId); }} />
      </View>
    );
  });
}

export function CapituloRevision({ capitulo, descargas, expandido, bloqueado, sinServidor, enCurso, alExpandir,
  alIncluir, alCancelar, alDescargar, alBorrar }: {
  capitulo: CapituloLocal; descargas: Descarga[]; expandido: boolean; bloqueado: boolean; sinServidor: boolean;
  enCurso: (id: string) => boolean; alExpandir: () => void; alIncluir: (incluido: boolean) => void;
  alCancelar: (id: string) => void; alDescargar: (id: string) => void; alBorrar: (id: string) => void;
}) {
  const { colores } = usarTema();
  const titulo = capitulo.titulo;
  return (
    <Tarjeta>
      <Texto variante="titulo">{capitulo.orden + 1}. {titulo}</Texto>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: medidas.espacio }}>
        <Texto style={{ flexShrink: 1 }}>{capitulo.incluido ? "Incluido en la narración" : "Omitido de la narración"}</Texto>
        <Switch accessibilityLabel={`Incluir ${titulo} en la narración`} value={capitulo.incluido}
          disabled={bloqueado || sinServidor || trabajoActivo(capitulo.estadoNarracion)}
          style={{ minHeight: medidas.zonaTactil, minWidth: medidas.zonaTactil }}
          trackColor={{ false: colores.borde, true: colores.primario }} onValueChange={alIncluir} />
      </View>
      {!capitulo.incluido && <Texto variante="secundario">{capitulo.motivoOmitido ?? "Capítulo excluido en la revisión."}</Texto>}
      <Boton etiqueta={expandido ? "Ocultar texto limpio" : "Ver texto limpio"} variante="secundario" alPulsar={alExpandir}
        accesibilidad={`${expandido ? "Ocultar" : "Ver"} texto limpio de ${titulo}`} />
      <PanelTrabajo capitulo={capitulo} bloqueado={bloqueado || sinServidor} alCancelar={alCancelar} />
      <ControlesDescarga descargas={descargas} titulo={titulo} bloqueado={bloqueado} sinServidor={sinServidor}
        enCurso={enCurso} alDescargar={alDescargar} alBorrar={alBorrar} />
    </Tarjeta>
  );
}
