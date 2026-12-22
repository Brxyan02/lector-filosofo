export type RutaMenu = "/" | "/perfil" | "/ajustes" | "/anadir";

export interface EntradaMenu {
  ruta: RutaMenu;
  etiqueta: string;
}

export const entradasMenu: readonly EntradaMenu[] = [
  { ruta: "/", etiqueta: "Biblioteca" },
    { ruta: "/ajustes", etiqueta: "Ajustes" },
];
