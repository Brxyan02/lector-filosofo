import { z } from "zod";

export const identificador = z.string().regex(/^[A-Za-z0-9_-]+$/);
export const enteroNoNegativo = z.number().int().nonnegative();
