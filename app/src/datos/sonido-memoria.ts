import { ajustesDeSonido, sonidoPorDefecto, type AjustesDeSonido, type RepositorioSonido } from "../dominio/sonido";

export function crearRepositorioSonidoMemoria(): RepositorioSonido {
  let actual: AjustesDeSonido = { ...sonidoPorDefecto };
  return {
    obtenerSonido: () => Promise.resolve({ ...actual }),
    async guardarSonido(ajustes) {
      actual = ajustesDeSonido.parse(ajustes);
      await Promise.resolve();
    },
  };
}
