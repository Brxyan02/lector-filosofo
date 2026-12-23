import { describe, expect, it } from "vitest";
import { detectarFormato, nombreMostrado } from "../../src/musica/dominio/cancion.ts";

const bytes = (...valores: number[]) => Uint8Array.from(valores);
const texto = (valor: string) => Array.from(valor).map((letra) => letra.charCodeAt(0));

describe("detectarFormato", () => {
  it("reconoce WAV, OGG, M4A y MP3 por su contenido", () => {
    expect(detectarFormato(bytes(...texto("RIFF"), 0, 0, 0, 0, ...texto("WAVE")))).toBe("wav");
    expect(detectarFormato(bytes(...texto("OggS"), 0, 2))).toBe("ogg");
    expect(detectarFormato(bytes(0, 0, 0, 24, ...texto("ftypM4A ")))).toBe("m4a");
    expect(detectarFormato(bytes(...texto("ID3"), 4, 0))).toBe("mp3");
    expect(detectarFormato(bytes(0xff, 0xfb, 0x90, 0x00))).toBe("mp3");
  });

  it("rechaza lo que no es audio", () => {
    expect(detectarFormato(bytes(...texto("%PDF-1.7")))).toBeUndefined();
    expect(detectarFormato(bytes(...texto("RIFF"), 0, 0, 0, 0, ...texto("AVI ")))).toBeUndefined();
    expect(detectarFormato(bytes(0xff, 0xf1, 0x50, 0x80))).toBeUndefined();
    expect(detectarFormato(bytes())).toBeUndefined();
    expect(detectarFormato(bytes(0xff))).toBeUndefined();
  });
});

describe("nombreMostrado", () => {
  it("quita la ruta y la extensión", () => {
    expect(nombreMostrado("../../etc/Mi canción.final.mp3")).toBe("Mi canción.final");
    expect(nombreMostrado("C:\\musica\\lluvia.wav")).toBe("lluvia");
  });

  it("limita a 80 caracteres y tiene nombre por defecto", () => {
    expect(Array.from(nombreMostrado(`${"ñ".repeat(120)}.mp3`))).toHaveLength(80);
    expect(nombreMostrado(".mp3")).toBe("Canción");
  });
});
