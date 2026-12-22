import { crearServidor } from "./servidor.ts";

const puerto = Number(process.env.PUERTO ?? 3000);
const servidor = crearServidor();
await servidor.listen({ host: "0.0.0.0", port: puerto });
