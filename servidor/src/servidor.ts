import Fastify from "fastify";

export function crearServidor() {
  const servidor = Fastify({ logger: false, bodyLimit: 1024 * 1024 });
  servidor.get("/salud", () => ({ estado: "activo" }));
  return servidor;
}
