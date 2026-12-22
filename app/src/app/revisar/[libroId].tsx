import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, FlatList, View } from "react-native";
import type { CapituloLocal } from "@/dominio/biblioteca";
import { motivoPdfRechazado } from "@/dominio/importacion";
import { capitulosPorNarrar, estimarMinutosNarracion } from "@/dominio/revision";
import { identificador } from "@/dominio/validacion";
import { usarAplicacion } from "@/estado/aplicacion";
import { usarRevision } from "@/estado/revision";
import { Boton, EstadoCargando, EstadoError, EstadoVacio, medidas, Pantalla, Tarjeta, Texto } from "@/ui";
import { CapituloRevision } from "@/ui/capitulo-revision";
import { usarEstiloLista } from "@/ui/lista";

type AplicacionLista = Extract<ReturnType<typeof usarAplicacion>, { estado: "lista" }>;
type Fila =
  | { tipo: "capitulo"; clave: string; capitulo: CapituloLocal }
  | { tipo: "parrafo"; clave: string; texto: string };

function filasRevision(capitulos: readonly CapituloLocal[], expandido: string | null): Fila[] {
  const filas: Fila[] = [];
  for (const capitulo of capitulos) {
    filas.push({ tipo: "capitulo", clave: capitulo.id, capitulo });
    if (expandido !== capitulo.id) continue;
    for (const [indice, texto] of capitulo.parrafos.entries()) {
      filas.push({ tipo: "parrafo", clave: `${capitulo.id}:${indice.toString()}`, texto });
    }
  }
  return filas;
}

function ContenidoRevision({ aplicacion, libroId }: { aplicacion: AplicacionLista; libroId: string }) {
  const router = useRouter();
  const estilo = usarEstiloLista();
  const estado = usarRevision(libroId, aplicacion.api, aplicacion.biblioteca);
  const { datos, voces, error, errorProgreso, operacion, actualizando, revision, descargas, ejecutar, actualizar } = estado;
  const [expandido, cambiarExpandido] = useState<string | null>(null);
  const [vozElegida, cambiarVoz] = useState<string | null>(null);
  const filas = useMemo(() => filasRevision(datos?.capitulos ?? [], expandido), [datos?.capitulos, expandido]);
  const pendientes = capitulosPorNarrar(datos?.capitulos ?? []);
  const preferida = vozElegida ?? aplicacion.preferencias.vozId;
  const voz = voces?.find(({ id }) => id === preferida) ?? voces?.at(0);
  const bloqueado = operacion !== null || actualizando;
  const confirmar = (titulo: string, mensaje: string, etiqueta: string, alPulsar: () => void) => {
    Alert.alert(titulo, mensaje, [{ text: "Volver", style: "cancel" }, { text: etiqueta, style: "destructive", onPress: alPulsar }]);
  };

  return (
    <FlatList {...estilo} data={filas} keyExtractor={({ clave }) => clave} refreshing={actualizando} onRefresh={actualizar}
      initialNumToRender={8} maxToRenderPerBatch={8}
      ListHeaderComponent={(
        <View style={{ gap: medidas.espacio }}>
          {datos?.libro && <Texto variante="titulo">{datos.libro.titulo}</Texto>}
          {error !== null && <EstadoError mensaje={error} reintentar={actualizar} />}
          {errorProgreso !== null && <EstadoError mensaje={errorProgreso} />}
          {operacion !== null && <EstadoCargando mensaje={operacion} />}
          {revision === null && (
            <Tarjeta>
              <Texto variante="secundario">Puedes leer el texto guardado y borrar descargas. Para narrar o descargar, vincula tu PC en Ajustes.</Texto>
              <Boton etiqueta="Ir a Ajustes" variante="secundario" alPulsar={() => { router.push("/ajustes"); }} />
            </Tarjeta>
          )}
          {filas.length > 0 && revision !== null && (
            <Tarjeta>
              <Texto variante="titulo">Narración</Texto>
              {voces === null && actualizando && <EstadoCargando mensaje="Consultando voces…" />}
              {voces?.length === 0 && <Texto variante="secundario">No hay voces disponibles. Añade una en el servidor y actualiza la revisión.</Texto>}
              {voces !== null && voces.length > 0 && (
                <View accessibilityRole="radiogroup" accessibilityLabel="Voz para narrar" style={{ gap: 6 }}>
                  {voces.map((opcion) => <Boton key={opcion.id} etiqueta={`${opcion.nombre} (${opcion.idioma})`} variante="secundario"
                    accesibilidad={`Voz: ${opcion.nombre} (${opcion.idioma})`} seleccionado={opcion.id === voz?.id}
                    deshabilitado={bloqueado} alPulsar={() => { cambiarVoz(opcion.id); }} />)}
                </View>
              )}
              <Texto variante="secundario">{pendientes.length === 0
                ? "No quedan capítulos incluidos por narrar." : `${pendientes.length.toString()} por narrar · ${estimarMinutosNarracion(pendientes).toString()} min de proceso aprox.`}</Texto>
              <Boton etiqueta="Narrar capítulos incluidos" deshabilitado={voz === undefined || pendientes.length === 0 || bloqueado}
                alPulsar={() => {
                  if (voz !== undefined) ejecutar("Enviando capítulos a la cola…", () => revision.narrar(libroId, voz.id),
                    "No se pudo confirmar toda la cola. Comprueba el servidor y el progreso antes de volver a intentarlo.");
                }} />
            </Tarjeta>
          )}
          {estado.conTrabajosActivos && revision !== null && <Texto variante="secundario">El progreso de los trabajos se actualiza automáticamente.</Texto>}
          {filas.length > 0 && <Texto variante="titulo">Capítulos</Texto>}
        </View>
      )}
      ListEmptyComponent={actualizando ? <EstadoCargando mensaje="Cargando capítulos…" />
        : datos?.libro?.estado === "con-error" ? <EstadoError mensaje={motivoPdfRechazado(datos.libro.motivoError)} />
        : error !== null ? undefined : <EstadoVacio titulo="No hay capítulos para revisar" mensaje={datos?.libro?.estado === "procesando"
          ? "El PC aún está preparando el texto. Actualiza la revisión en unos minutos."
          : "Vuelve a Biblioteca, actualiza la lista y selecciona un libro disponible."} />}
      renderItem={({ item }) => {
        if (item.tipo === "parrafo") return <Texto selectable style={{ lineHeight: 25, paddingHorizontal: 8 }}>{item.texto}</Texto>;
        const { capitulo } = item;
        return (
          <CapituloRevision capitulo={capitulo} descargas={datos?.descargas.get(capitulo.id) ?? []} expandido={expandido === capitulo.id}
            bloqueado={bloqueado} sinServidor={revision === null} enCurso={descargas.enCurso}
            alExpandir={() => { cambiarExpandido((actual) => actual === capitulo.id ? null : capitulo.id); }}
            alIncluir={(incluido) => {
              if (revision !== null) ejecutar("Guardando selección…", () => revision.incluir(capitulo.id, incluido),
                "No se pudo cambiar la selección del capítulo. Actualiza e inténtalo de nuevo.");
            }}
            alCancelar={(id) => {
              if (revision === null) return;
              confirmar("¿Cancelar narración?", `Se detendrá la narración de «${capitulo.titulo}».`, "Cancelar narración", () => {
                ejecutar("Cancelando narración…", () => revision.cancelar(id, capitulo.id),
                  "No se pudo cancelar la narración. Actualiza el progreso e inténtalo de nuevo.");
              });
            }}
            alDescargar={(id) => {
              ejecutar("Descargando audio…", () => descargas.descargar(id),
                "No se pudo descargar el audio. Comprueba la conexión y el espacio libre, y vuelve a intentarlo.");
            }}
            alBorrar={(id) => {
              confirmar("¿Borrar descarga?", `Se borrará el audio de «${capitulo.titulo}» del teléfono. El avance se conserva.`, "Borrar descarga", () => {
                ejecutar("Borrando descarga…", () => descargas.borrar(id), "No se pudo borrar la descarga. Inténtalo de nuevo.");
              });
            }}
          />
        );
      }}
    />
  );
}

export default function RevisarTexto() {
  const parametros = useLocalSearchParams();
  const libroId = identificador.safeParse(parametros.libroId);
  const aplicacion = usarAplicacion();
  if (!libroId.success) return <Pantalla><EstadoError mensaje="El libro no es válido. Vuelve a Biblioteca y selecciona un libro." /></Pantalla>;
  if (aplicacion.estado === "cargando") return <Pantalla><EstadoCargando /></Pantalla>;
  if (aplicacion.estado === "error") return <Pantalla><EstadoError mensaje="No se pudo abrir la biblioteca." reintentar={aplicacion.reintentar} /></Pantalla>;
  return <ContenidoRevision key={libroId.data} aplicacion={aplicacion} libroId={libroId.data} />;
}
