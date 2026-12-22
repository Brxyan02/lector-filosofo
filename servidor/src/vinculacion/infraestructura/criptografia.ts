import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { CriptografiaDeVinculacion } from "../aplicacion/puertos.ts";

export const criptografia: CriptografiaDeVinculacion = {
  generarCodigo: () => randomInt(1_000_000).toString().padStart(6, "0"),
  generarSal: () => randomBytes(16),
  generarId: () => randomUUID(),
  generarCredencial: () => randomBytes(32).toString("base64url"),
  huellaDeCodigo: (codigo, sal) => scryptSync(codigo, sal, 32),
  huellaDeCredencial: (credencial) => createHash("sha256").update(credencial).digest(),
  huellasIguales: (primera, segunda) => primera.length === segunda.length && timingSafeEqual(primera, segunda),
};
