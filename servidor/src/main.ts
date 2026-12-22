import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { abrirBase, cargarConfiguracion } from "./nucleo/index.ts";
import { crearServidor } from "./servidor.ts";

const configuracion = cargarConfiguracion(process.env);
mkdirSync(configuracion.datos, { recursive: true });
const base = abrirBase(join(configuracion.datos, "base.sqlite"));
const servidor = crearServidor({ base, configuracion });
await servidor.listen({ host: "0.0.0.0", port: configuracion.puerto });
