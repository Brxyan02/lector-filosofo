import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

type Carga<T> = { estado: "cargando" } | { estado: "error" } | { estado: "lista"; datos: T };

export function usarCargaEnFoco<T>(cargar: () => Promise<T>) {
  const [carga, cambiarCarga] = useState<Carga<T>>({ estado: "cargando" });
  const [intento, cambiarIntento] = useState(0);
  useFocusEffect(useCallback(() => {
    const control = new AbortController();
    cambiarCarga({ estado: "cargando" });
    void cargar().then((datos) => {
      if (!control.signal.aborted) cambiarCarga({ estado: "lista", datos });
    }).catch(() => {
      if (!control.signal.aborted) cambiarCarga({ estado: "error" });
    });
    return () => { control.abort(); };
  }, [cargar, intento]));
  return { carga, reintentar: () => { cambiarIntento((valor) => valor + 1); } };
}
