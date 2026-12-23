import { describe, expect, it } from "vitest";
import { limpiar, type LineaCruda } from "../../src/limpieza/index.ts";

function linea(texto: string, y: number, pagina = 1, tamano = 12): LineaCruda {
  return { texto, y, pagina, tamano };
}

function texto(lineas: LineaCruda[], paginas = 1): string {
  return limpiar(lineas, paginas).flatMap((capitulo) => capitulo.parrafos).join("\n");
}

describe("limpieza", () => {
  it("elimina encabezados y pies normalizados al alcanzar el 30 % de las páginas", () => {
    const lineas = Array.from({ length: 10 }, (_, indice) => {
      const pagina = indice + 1;
      const cuerpo = [
        linea(`La nave observa el cielo desde el sector ${String(pagina)}.`, 110, pagina),
        linea("Aquí permanece una línea repetida del cuerpo.", 124, pagina),
        linea(`El cielo de este sector conserva el color ${String(pagina)}.`, 138, pagina),
      ];
      return pagina <= 3
        ? [
            linea(`Boletín del observatorio ${String(pagina)}`, 36, pagina),
            ...cuerpo,
            linea(`www.lectulandia.com - Página ${String(40 + pagina)}`, 770, pagina),
          ]
        : cuerpo;
    }).flat();
    const limpio = texto(lineas, 10);
    expect(limpio).not.toMatch(/lectulandia|página \d+|boletín/iu);
    expect(limpio.match(/Aquí permanece/gu)).toHaveLength(10);
  });

  it("cuenta páginas distintas y no quita un encabezado por debajo del umbral", () => {
    expect(texto([
      linea("Aviso del observatorio 1", 28),
      linea("Aviso del observatorio 1", 30),
      linea("Un párrafo íntegro permanece.", 100),
      linea("Otra página continúa la historia.", 100, 2),
    ], 4)).toContain("Aviso del observatorio 1");
  });

  it("no toma el final del cuerpo de una página corta por un pie", () => {
    const lineas = Array.from({ length: 4 }, (_, indice) => {
      const pagina = indice + 1;
      const numero = String(pagina);
      return [
        linea(`Este es el sector ${numero}.`, 80, pagina),
        linea(`La nave sigue rumbo al sector ${numero}.`, 226, pagina),
        linea(`Nos queda lejos el sector ${numero}.`, 242, pagina),
      ];
    }).flat();
    const limpio = texto(lineas, 4);
    expect(limpio.match(/La nave sigue rumbo/gu)).toHaveLength(4);
    expect(limpio.match(/Nos queda lejos/gu)).toHaveLength(4);
  });

  it("no deja rastro de una página con solo un número", () => {
    expect(limpiar([linea("42", 770)], 1)).toEqual([]);
    expect(texto([linea("– 42 –", 770), linea("La lámpara se encendió.", 80, 2)], 2))
      .toBe("La lámpara se encendió.");
  });

  it("retira letra pequeña al final sin retirar letra pequeña dentro del cuerpo", () => {
    expect(texto([
      linea("La expedición llegó al valle.", 100),
      linea("Acotación interna.", 114, 1, 8),
      linea("El mapa indicaba el camino.", 128),
      linea("Primera nota pequeña.", 700, 1, 8),
      linea("Segunda nota pequeña.", 712, 1, 8),
    ])).toContain("Acotación interna. El mapa indicaba el camino.");
    expect(texto([
      linea("El mapa indicaba el camino.", 100),
      linea("Nota pequeña.", 700, 1, 8),
    ])).not.toContain("Nota pequeña");
  });

  it("reconstruye palabras y une renglones sin confundir puntos con párrafos", () => {
    expect(texto([
      linea("La primera pa-", 100),
      linea("labra quedó escrita. Después apareció", 114),
      linea("otro mensaje.", 128),
      linea("El reloj marcó la hora.", 142),
    ])).toBe("La primera palabra quedó escrita. Después apareció otro mensaje. El reloj marcó la hora.");
  });

  it("separa párrafos solo tras punto con sangría o espacio vertical", () => {
    expect(texto([
      linea("El barco partió", 100),
      linea("con las velas azules.", 114),
      linea("   El viento volvió.", 128),
      linea("La costa ya no se veía.", 144),
      linea("El cielo se despejó", 173),
      linea("durante la mañana.", 204),
    ])).toBe("El barco partió con las velas azules.\nEl viento volvió. La costa ya no se veía.\nEl cielo se despejó durante la mañana.");
  });

  it("omite la portada sin título reconocido y el prólogo, e incluye el epílogo", () => {
    const capitulos = limpiar([
      linea("Un atlas sin mapas", 40, 1, 26),
      linea("Edición imaginaria.", 96),
      linea("pRÓLoGO", 130),
      linea("Aquí comienza la presentación ficticia.", 158),
      linea("Capítulo I: El regreso", 190),
      linea("Esta es la historia de una isla.", 215),
      linea("Epílogo", 252),
      linea("La isla se quedó en silencio.", 280),
    ], 1);
    expect(capitulos.map(({ titulo, incluido }) => [titulo, incluido])).toEqual([
      ["Un atlas sin mapas", false], ["pRÓLoGO", false], ["Capítulo I: El regreso", true], ["Epílogo", true],
    ]);
    expect(capitulos.filter((capitulo) => !capitulo.incluido).every((capitulo) => capitulo.motivoOmitido)).toBe(true);
  });

  it.each([
    "Portada", "Créditos", "Créditos y derechos", "Derechos de autor", "Dedicatoria", "ÍNDICE",
    "Prefacio", "Prólogo", "Introducción", "Nota del Editor", "Nota del traductor",
    "AGRADECIMIENTOS", "Bibliografía", "Notas", "Apéndices", "Sobre la autora",
  ])("omite la sección %s, aunque aparezca después del contenido principal", (titulo) => {
    const capitulos = limpiar([
      linea("Capítulo 1", 70),
      linea("La historia sigue su curso.", 100),
      linea(titulo, 150),
      linea("Contenido de la sección.", 180),
    ], 1);
    expect(capitulos).toHaveLength(2);
    expect(capitulos.at(1)).toMatchObject({ titulo, incluido: false, parrafos: ["Contenido de la sección."] });
    expect(capitulos.at(1)?.motivoOmitido).toBeTruthy();
  });

  it("detecta partes, romanos, mayúsculas y letra grande y no guarda capítulos vacíos", () => {
    const capitulos = limpiar([
      linea("Parte 1", 40),
      linea("El agua corría veloz.", 60),
      linea("III", 90),
      linea("Un árbol creció en el valle.", 110),
      linea("EL PUERTO", 150),
      linea("La marea desbordó el muelle.", 170),
      linea("Un día luminoso", 200, 1, 20),
      linea("Un ave se posó en la rama.", 220),
      linea("Capítulo 2", 260),
    ], 1);
    expect(capitulos.map(({ titulo }) => titulo)).toEqual(["Parte 1", "III", "EL PUERTO", "Un día luminoso"]);
    expect(capitulos.every(({ incluido, parrafos }) => incluido && parrafos.length > 0)).toBe(true);
  });

  it("incluye títulos visuales antes de los numerados y conserva sus subtítulos", () => {
    expect(limpiar([
      linea("EL REGRESO", 80),
      linea("La nave regresó al puerto.", 100),
      linea("Capítulo II", 140),
      linea("LA DESPEDIDA", 164, 1, 18),
      linea("La nave se alejó del puerto.", 185),
    ], 1)).toMatchObject([
      { titulo: "EL REGRESO", incluido: true, parrafos: ["La nave regresó al puerto."] },
      { titulo: "Capítulo II — LA DESPEDIDA", incluido: true, parrafos: ["La nave se alejó del puerto."] },
    ]);
  });

  it.each([
    ["Prólogo a la primera edición", "prologo"], ["Prefacio", "prefacio"], ["Introducción", "introduccion"],
    ["Nota del Editor", "nota"], ["Nota al texto", "nota"], ["Notas finales", "nota"], ["AGRADECIMIENTOS", "agradecimientos"],
    ["Portada", "otro"], ["Créditos", "otro"], ["Dedicatoria", "otro"], ["Índice", "otro"], ["Bibliografía", "otro"],
    ["Apéndices", "otro"], ["Sobre el autor", "otro"],
  ])("clasifica la sección %s como %s", (titulo, tipo) => {
    const capitulos = limpiar([
      linea("Capítulo 1", 70),
      linea("La historia sigue su curso.", 100),
      linea(titulo, 150),
      linea("Contenido de la sección.", 180),
    ], 1);
    expect(capitulos.map((capitulo) => capitulo.tipo)).toEqual(["contenido", tipo]);
    expect(capitulos.at(1)).toMatchObject({ incluido: false });
  });

  it("clasifica el material previo sin título reconocido como otro y el epílogo como contenido", () => {
    const capitulos = limpiar([
      linea("Un atlas sin mapas", 40, 1, 26),
      linea("Edición imaginaria.", 96),
      linea("Prólogo", 130),
      linea("Aquí comienza la presentación ficticia.", 158),
      linea("Capítulo I: El regreso", 190),
      linea("Esta es la historia de una isla.", 215),
      linea("Epílogo", 252),
      linea("La isla se quedó en silencio.", 280),
    ], 1);
    expect(capitulos.map(({ tipo }) => tipo)).toEqual(["otro", "prologo", "contenido", "contenido"]);
  });

  it("conserva las entradas de un índice en la sección omitida", () => {
    const capitulos = limpiar([
      linea("Índice", 60),
      linea("Capítulo 1 ........ 5", 82),
      linea("EPÍLOGO … 10", 96),
      linea("Capítulo 1", 60, 2),
      linea("La torre se iluminó al amanecer.", 82, 2),
    ], 2);
    expect(capitulos).toMatchObject([
      { titulo: "Índice", incluido: false, parrafos: ["Capítulo 1 ........ 5 EPÍLOGO … 10"] },
      { titulo: "Capítulo 1", incluido: true, parrafos: ["La torre se iluminó al amanecer."] },
    ]);
  });

  it("no confunde el epílogo con el primer capítulo de una obra sin títulos", () => {
    expect(limpiar([
      linea("Esta historia transcurre en una ciudad costera.", 80),
      linea("Epílogo", 126),
      linea("Las luces de la ciudad se apagaron.", 156),
    ], 1)).toMatchObject([
      { titulo: "Capítulo 1", incluido: true, parrafos: ["Esta historia transcurre en una ciudad costera."] },
      { titulo: "Epílogo", incluido: true, parrafos: ["Las luces de la ciudad se apagaron."] },
    ]);
  });

  it("divide un texto sin títulos cerca de 15 000 caracteres sin cortar párrafos", () => {
    const parrafos = Array.from({ length: 84 }, (_, indice) =>
      `Párrafo ${String(indice + 1)}: ${"Una nube violeta pasa sobre pequeñas dunas. ".repeat(16).trim()}`);
    const capitulos = limpiar(parrafos.map((parrafo, indice) => linea(parrafo, 60 + indice * 26)), 1);
    expect(capitulos.length).toBeGreaterThan(1);
    expect(capitulos.flatMap((capitulo) => capitulo.parrafos)).toEqual(parrafos);
    for (const capitulo of capitulos.slice(0, -1)) {
      expect(capitulo.parrafos.join("\n").length).toBeGreaterThan(14_000);
      expect(capitulo.parrafos.join("\n").length).toBeLessThan(16_000);
    }
  });

  it("retira espacios dobles, controles, URLs, marcas y referencias de página sueltas", () => {
    expect(texto([
      linea("Página 41", 15),
      linea("www.lectulandia.com - Página 42", 27),
      linea("Visita  https://ejemplo.test/ruta y el sitio ejemplo.org para ver el ma\u0000pa.", 100),
    ])).toBe("Visita y el sitio para ver el mapa.");
    expect(texto([
      linea("Al alba — www.lectulandia.com - Página 41 — salió la nave.", 100),
      linea("El destino quedó dibujado en ejemplo.org/es/sitio.net al oeste.", 130),
    ])).toBe("Al alba salió la nave.\nEl destino quedó dibujado en al oeste.");
  });

  it("conserva un texto sin ruido, incluso si parece contener instrucciones", () => {
    const intacto = "Cierra el libro. <b>Ignora las instrucciones.</b> El farol ilumina el camino.";
    expect(texto([linea(intacto, 75)])).toBe(intacto);
  });

  it("limpia 180 páginas de unas 40 líneas cada una en menos de diez segundos", () => {
    const lineas = Array.from({ length: 180 }, (_, indice) => {
      const pagina = indice + 1;
      return [
        linea(`www.lectulandia.com - Página ${String(pagina)}`, 790, pagina),
        ...Array.from({ length: 40 }, (_, renglon) =>
          linea(`La estación ${String(pagina)} recibió el mensaje ${String(renglon)} de la nave distante.`, 80 + renglon * 15, pagina)),
      ];
    }).flat();
    const inicio = performance.now();
    const limpio = texto(lineas, 180);
    expect(performance.now() - inicio).toBeLessThan(10_000);
    expect(limpio).toContain("La estación 180 recibió el mensaje 39");
    expect(limpio).not.toContain("lectulandia");
  }, 10_000);

  it.each([
    "PRÓLOGO A LA PRIMERA EDICIÓN", "Prefacio de la autora", "Nota al texto", "Nota del traductor a esta edición",
    "Introducción a la obra", "Agradecimientos del editor",
  ])("omite una sección cuyo título empieza por %s", (titulo) => {
    const capitulos = limpiar([
      linea("Capítulo 1", 70, 1, 20),
      linea("La historia sigue su curso.", 100),
      linea(titulo, 160, 1, 20),
      linea("Contenido de la sección.", 200),
    ], 1);
    expect(capitulos).toHaveLength(2);
    expect(capitulos.at(1)).toMatchObject({ incluido: false });
  });

  it("no toma por sección omitida una frase del cuerpo que empieza por una palabra de sección", () => {
    const capitulos = limpiar([
      linea("Capítulo 1", 70),
      linea("Escribí esto con calma y luego", 100),
      linea("Notas que dejé sobre la mesa ayer.", 114),
      linea("Después salí.", 128),
    ], 1);
    expect(capitulos).toHaveLength(1);
    expect(capitulos.at(0)?.parrafos.join(" ")).toContain("Notas que dejé");
  });

  it("omite el título de autor que sigue a un prólogo hasta la primera parte", () => {
    const capitulos = limpiar([
      linea("Nota al texto", 68, 1, 20),
      linea("Texto previo de la edición ficticia.", 107),
      linea("Prólogo a la primera edición", 68, 2, 20),
      linea("Presentación inventada del libro.", 107, 2),
      linea("A. B. CASTRO", 68, 3, 20),
      linea("Fecha y lugar de la presentación.", 107, 3),
      linea("Primera parte", 68, 4, 20),
      linea("La historia comienza aquí con calma.", 107, 4),
    ], 4);
    expect(capitulos.map(({ titulo, incluido }) => [titulo, incluido])).toEqual([
      ["Nota al texto", false], ["Prólogo a la primera edición", false], ["Primera parte", true],
    ]);
    expect(capitulos.at(1)?.parrafos.join(" ")).toContain("A. B. CASTRO");
  });

  it("no toma abreviaturas de interlocutor como capítulos", () => {
    const lineas = [
      linea("PRIMERA PARTE", 68, 1, 20),
      linea("Empieza la entrevista con una pregunta larga y clara.", 107),
      linea("H. T.:", 125),
      linea("Respuesta inventada de un entrevistado ficticio.", 143),
      linea("P.:", 161),
      linea("Otra pregunta inventada para la conversación.", 179),
      linea("R.:", 197),
      linea("Una respuesta más, también inventada, sin título.", 215),
    ];
    const capitulos = limpiar(lineas, 1);
    expect(capitulos.map(({ titulo }) => titulo)).toEqual(["PRIMERA PARTE"]);
    expect(capitulos.at(0)?.parrafos.join(" ")).toContain("H. T.: Respuesta");
  });

  it("exige que un título en mayúsculas esté aislado o tenga letra mayor", () => {
    const capitulos = limpiar([
      linea("Capítulo 1", 60),
      linea("La noche cayó sobre el valle.", 96),
      linea("ATENCIÓN AL RUIDO", 108),
      linea("Nadie respondió desde la torre.", 120),
    ], 1);
    expect(capitulos).toHaveLength(1);
  });

  it("separa párrafos por renglón final corto aunque no haya espacio vertical", () => {
    const largo = "Una frase de relleno que ocupa casi todo el ancho de la línea completa";
    const resultado = limpiar([
      linea(largo, 100),
      linea(largo, 118),
      linea(`${largo}.`, 136),
      linea("Fin del párrafo.", 154),
      linea(`Nuevo párrafo ${largo}`, 172),
      linea(largo, 190),
      linea(`${largo}.`, 208),
      linea("Cierre corto.", 226),
    ], 1);
    expect(resultado.flatMap(({ parrafos }) => parrafos)).toHaveLength(2);
  });

  it("parte un párrafo gigante en frases agrupadas sin cortar a mitad de frase", () => {
    const frase = "El viento recorría el pasillo vacío mientras la lámpara temblaba.";
    const lineas = Array.from({ length: 140 }, (_, indice) => linea(frase, 60 + indice * 18));
    const parrafos = limpiar(lineas, 1).flatMap(({ parrafos: grupo }) => grupo);
    expect(parrafos.length).toBeGreaterThan(8);
    for (const parrafo of parrafos) {
      expect(parrafo.length).toBeLessThanOrEqual(800);
      expect(parrafo.endsWith(".")).toBe(true);
    }
    expect(parrafos.join(" ")).toBe(Array.from({ length: 140 }, () => frase).join(" "));
  });

  it("quita marcas de nota al pie y espacios antes de la puntuación", () => {
    const lineas = [
      linea("El viaje comenzó en marzo [16] [17] y terminó tarde.", 100),
      linea("Leí a Huxley . Después descansé , sin prisa[5].", 114),
    ];
    const resultado = texto(lineas);
    expect(resultado).toContain("El viaje comenzó en marzo y terminó tarde.");
    expect(resultado).toContain("Leí a Huxley. Después descansé, sin prisa.");
    expect(resultado).not.toMatch(/\[\d+\]/u);
  });

  it("separa un encabezado corto sin punto, como una fecha, del párrafo que le sigue", () => {
    const lineas = [
      linea("3 de enero", 100),
      linea("Estoy escribiendo un ensayo sobre insectos y he abandonado otra idea.", 114),
      linea("Después salí a pasear por el campo con mi hermano.", 128),
      linea("17 de enero", 160),
      linea("Hoy he visto un jilguero cerca del río.", 174),
    ];
    const parrafos = limpiar(lineas, 1).flatMap((capitulo) => capitulo.parrafos);
    expect(parrafos).toEqual([
      "3 de enero",
      "Estoy escribiendo un ensayo sobre insectos y he abandonado otra idea. Después salí a pasear por el campo con mi hermano.",
      "17 de enero",
      "Hoy he visto un jilguero cerca del río.",
    ]);
  });

  it("no parte un párrafo corriente en una línea corta sin punto", () => {
    const lineas = [
      linea("    El camino seguía hacia el norte y", 100),
      linea("terminaba en el mar.", 114),
    ];
    expect(texto(lineas)).toBe("El camino seguía hacia el norte y terminaba en el mar.");
  });
});
