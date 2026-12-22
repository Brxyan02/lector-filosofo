import { z } from "zod";

export const preferenciaTema = z.enum(["sistema", "claro", "oscuro"]);
export type PreferenciaTema = z.infer<typeof preferenciaTema>;
export type Tema = Exclude<PreferenciaTema, "sistema">;

export function resolverTema(preferencia: PreferenciaTema, sistema: "light" | "dark" | null | undefined): Tema {
  return preferencia === "sistema" ? (sistema === "dark" ? "oscuro" : "claro") : preferencia;
}
