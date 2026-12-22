import { AJUSTES_LECTURA_POR_DEFECTO } from "@lector/contratos";
import { describe, expect, it } from "vitest";
import { cambiarAdelanto, cambiarInterruptor, tiposDeParte } from "../src/dominio/ajustes-lectura";
import { entradasMenu } from "../src/dominio/menu";
import { extensionFoto, formatearTiempoEscuchado, inicialDelNombre, validarFoto } from "../src/dominio/perfil";
import { colorPortada, crearServicioPortadas, type AlmacenPortadas } from "../src/dominio/portadas";

function luminancia(hex: string) {
  const canales = [1, 3, 5].map((inicio) => {
    const valor = parseInt(hex.slice(inicio, inicio + 2), 16) / 255;
    return valor <= 0.03928 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (canales[0] ?? 0) + 0.7152 * (canales[1] ?? 0) + 0.0722 * (canales[2] ?? 0);
}

function almacenEnMemoria(): AlmacenPortadas & { archivos: Map<string, Uint8Array> } {
  const archivos = new Map<string, Uint8Array>();
  return {
    archivos,
    existente: (id) => archivos.has(id) ? `file:///${id}.jpg` : null,
    guardar(id, bytes) {
      archivos.set(id, bytes);
      return Promise.resolve(`file:///${id}.jpg`);
    },
    borrar(id) {
      archivos.delete(id);
      return Promise.resolve();
    },
  };
}

describe("ajustes de lectura", () => {
  it("tiene un interruptor por cada tipo de parte salvo el contenido", () => {
    expect(tiposDeParte.map(({ etiqueta }) => etiqueta)).toEqual(["Prefacio", "Prólogo", "Introducción", "Notas", "Agradecimientos", "Otros"]);
    expect(cambiarInterruptor(AJUSTES_LECTURA_POR_DEFECTO, "leerPrologo", true)).toMatchObject({ leerPrologo: true, leerNotas: false });
  });

  it("limita el adelanto entre 0 y 10", () => {
    expect(cambiarAdelanto({ ...AJUSTES_LECTURA_POR_DEFECTO, adelanto: 2 }, 1).adelanto).toBe(3);
    expect(cambiarAdelanto({ ...AJUSTES_LECTURA_POR_DEFECTO, adelanto: 10 }, 1).adelanto).toBe(10);
    expect(cambiarAdelanto({ ...AJUSTES_LECTURA_POR_DEFECTO, adelanto: 0 }, -1).adelanto).toBe(0);
  });
});

describe("menú y perfil", () => {
  it("ofrece las cuatro entradas del menú", () => {
    expect(entradasMenu.map(({ etiqueta }) => etiqueta)).toEqual(["Biblioteca", "Perfil", "Ajustes", "Añadir libro"]);
  });

  it("formatea el tiempo, la inicial y valida la foto", () => {
    expect(formatearTiempoEscuchado(59)).toBe("0 min");
    expect(formatearTiempoEscuchado(3 * 3600 + 5 * 60)).toBe("3 h 05 min");
    expect(inicialDelNombre("  ángel")).toBe("Á");
    expect(inicialDelNombre("")).toBe("L");
    expect(extensionFoto("image/png")).toBe("png");
    expect(() => extensionFoto("application/pdf")).toThrow(/imagen/);
    expect(() => validarFoto("image/jpeg", 16 * 1024 * 1024)).toThrow(/15 MB/);
    expect(validarFoto("image/jpeg", 1024)).toBe("jpg");
  });
});

describe("portadas", () => {
  it("deriva un color estable con contraste suficiente para texto blanco", () => {
    expect(colorPortada("El mundo como voluntad")).toBe(colorPortada("El mundo como voluntad"));
    for (let indice = 0; indice < 200; indice++) {
      const color = colorPortada(`Título ${indice.toString()}`);
      expect(color).toMatch(/^#[0-9a-f]{6}$/);
      expect(1.05 / (luminancia(color) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("guarda la portada una vez, comparte la descarga en curso y recuerda los fallos", async () => {
    const almacen = almacenEnMemoria();
    let llamadas = 0;
    const servicio = crearServicioPortadas({
      descargarPortada(id) {
        llamadas++;
        return id === "sin" ? Promise.reject(new Error("404")) : Promise.resolve(new Uint8Array([0xff, 0xd8, 0xff]));
      },
    }, almacen);
    const [primera, segunda] = await Promise.all([servicio.obtener("a"), servicio.obtener("a")]);
    expect(primera).toBe("file:///a.jpg");
    expect(segunda).toBe(primera);
    expect(await servicio.obtener("a")).toBe(primera);
    expect(llamadas).toBe(1);
    expect(await servicio.obtener("sin")).toBeNull();
    expect(await servicio.obtener("sin")).toBeNull();
    expect(llamadas).toBe(2);
    servicio.reintentarFallidas();
    expect(await servicio.obtener("sin")).toBeNull();
    expect(llamadas).toBe(3);
    await servicio.olvidar("a");
    expect(almacen.archivos.has("a")).toBe(false);
  });

  it("sin conexión solo usa lo que ya está guardado", async () => {
    const almacen = almacenEnMemoria();
    await almacen.guardar("a", new Uint8Array([1]));
    const servicio = crearServicioPortadas(null, almacen);
    expect(await servicio.obtener("a")).toBe("file:///a.jpg");
    expect(await servicio.obtener("b")).toBeNull();
  });
});
