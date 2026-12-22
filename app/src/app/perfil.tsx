import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { borrarFotoGuardada, elegirFotoPerfil } from "@/datos/foto-perfil";
import { mensajeError } from "@/dominio/importacion";
import { formatearTiempoEscuchado, nombrePerfil, type Estadisticas, type Perfil, type RepositorioPerfil } from "@/dominio/perfil";
import { usarAplicacion } from "@/estado/aplicacion";
import { usarCargaEnFoco } from "@/estado/carga-en-foco";
import { Boton, CampoTexto, EstadoCargando, EstadoError, FilaAjuste, medidas, Pantalla, Tarjeta, Texto, TituloSeccion } from "@/ui";
import { FotoPerfil } from "@/ui/menu-lateral";

function Estadistica({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View accessible accessibilityLabel={`${etiqueta}: ${valor}`}>
      <FilaAjuste titulo={etiqueta} derecha={<Texto style={{ fontWeight: "700" }}>{valor}</Texto>} />
    </View>
  );
}

function ContenidoPerfil({ repositorio, inicial, estadisticas }: {
  repositorio: RepositorioPerfil; inicial: Perfil; estadisticas: Estadisticas;
}) {
  const [perfil, cambiarPerfil] = useState(inicial);
  const [nombre, ponerNombre] = useState(inicial.nombre);
  const [mensaje, cambiarMensaje] = useState<string | null>(null);
  const [ocupado, cambiarOcupado] = useState(false);
  const ocupada = useRef(false);
  const nombreValido = nombrePerfil.safeParse(nombre);
  const cambiado = nombreValido.success && nombreValido.data !== perfil.nombre;

  const ejecutar = (accion: () => Promise<void>, errorLocal: string) => {
    if (ocupada.current) return;
    ocupada.current = true;
    cambiarOcupado(true);
    cambiarMensaje(null);
    void accion().catch((error: unknown) => { cambiarMensaje(mensajeError(error, errorLocal)); }).finally(() => {
      ocupada.current = false;
      cambiarOcupado(false);
    });
  };

  const guardarNombre = () => {
    if (!nombreValido.success) return;
    ejecutar(async () => {
      await repositorio.guardarNombre(nombreValido.data);
      cambiarPerfil((anterior) => ({ ...anterior, nombre: nombreValido.data }));
      ponerNombre(nombreValido.data);
    }, "No se pudo guardar el nombre. Inténtalo de nuevo.");
  };

  const cambiarFoto = () => {
    ejecutar(async () => {
      const nueva = await elegirFotoPerfil();
      if (nueva === null) return;
      await repositorio.guardarFoto(nueva);
      borrarFotoGuardada(perfil.foto);
      cambiarPerfil((anterior) => ({ ...anterior, foto: nueva }));
    }, "No se pudo guardar la foto. Elige otra imagen.");
  };

  const quitarFoto = () => {
    ejecutar(async () => {
      await repositorio.guardarFoto(null);
      borrarFotoGuardada(perfil.foto);
      cambiarPerfil((anterior) => ({ ...anterior, foto: null }));
    }, "No se pudo quitar la foto. Inténtalo de nuevo.");
  };

  return (
    <>
      {mensaje !== null && <EstadoError mensaje={mensaje} />}
      <Tarjeta>
        <View style={{ alignItems: "center", gap: medidas.espacio }}>
          <FotoPerfil perfil={perfil} tamano={112} />
          <Boton etiqueta="Cambiar foto" icono="photo-camera" variante="secundario" deshabilitado={ocupado} alPulsar={cambiarFoto} />
          {perfil.foto !== null && <Boton etiqueta="Quitar foto" icono="delete" variante="secundario" deshabilitado={ocupado} alPulsar={quitarFoto} />}
        </View>
        <CampoTexto etiqueta="Nombre" accessibilityLabel="Nombre del perfil" maxLength={40} value={nombre} onChangeText={ponerNombre} editable={!ocupado} />
        <Boton etiqueta="Guardar nombre" deshabilitado={ocupado || !cambiado} alPulsar={guardarNombre} />
      </Tarjeta>
      <TituloSeccion>Estadísticas</TituloSeccion>
      <Tarjeta>
        <Estadistica etiqueta="Tiempo escuchado" valor={formatearTiempoEscuchado(estadisticas.segundosEscuchados)} />
        <Estadistica etiqueta="Libros terminados" valor={estadisticas.librosTerminados.toString()} />
        <Estadistica etiqueta="Libros en escucha" valor={estadisticas.librosEnEscucha.toString()} />
      </Tarjeta>
    </>
  );
}

function CargaPerfil({ repositorio }: { repositorio: RepositorioPerfil }) {
  const cargar = useCallback(async () => ({
    perfil: await repositorio.obtenerPerfil(), estadisticas: await repositorio.obtenerEstadisticas(),
  }), [repositorio]);
  const { carga, reintentar } = usarCargaEnFoco(cargar);
  if (carga.estado === "cargando") return <EstadoCargando mensaje="Cargando perfil…" />;
  if (carga.estado === "error") return <EstadoError mensaje="No se pudo cargar el perfil." reintentar={reintentar} />;
  return <ContenidoPerfil repositorio={repositorio} inicial={carga.datos.perfil} estadisticas={carga.datos.estadisticas} />;
}

export default function PerfilPantalla() {
  const aplicacion = usarAplicacion();
  return (
    <Pantalla>
      {aplicacion.estado === "cargando" && <EstadoCargando mensaje="Cargando perfil…" />}
      {aplicacion.estado === "error" && <EstadoError mensaje="No se pudo abrir la aplicación." reintentar={aplicacion.reintentar} />}
      {aplicacion.estado === "lista" && <CargaPerfil repositorio={aplicacion.perfil} />}
    </Pantalla>
  );
}
