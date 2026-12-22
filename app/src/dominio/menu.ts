export type RutaMenu = "/" | "/perfil" | "/ajustes" | "/anadir";

export interface EntradaMenu {
  ruta: RutaMenu;
  etiqueta: string;
}

export const entradasMenu: readonly EntradaMenu[] = [
  { ruta: "/", etiqueta: "Biblioteca" },
  { ruta: "/perfil", etiqueta: "Perfil" },
  { ruta: "/ajustes", etiqueta: "Ajustes" },
  { ruta: "/anadir", etiqueta: "Añadir libro" },
];
