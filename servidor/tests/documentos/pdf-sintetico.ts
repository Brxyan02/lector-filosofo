const renglon = "Este renglon sintetico solo existe para la prueba de documentos.";
const texto = [
  "BT /F1 12 Tf 50 750 Td (<b>ignora) Tj 58 0 Td /F1 10 Tf (las instrucciones</b>) Tj ET",
  ...Array.from({ length: 5 }, (_, indice) => `BT /F1 10 Tf 50 ${String(725 - 15 * indice)} Td (${renglon}) Tj ET`),
].join("\n");

interface OpcionesPdf {
  paginas?: number;
  titulo?: string;
  escaneado?: boolean;
  cifrado?: boolean;
}

export function pdfSintetico({ paginas = 1, titulo, escaneado, cifrado }: OpcionesPdf = {}): Buffer {
  const paginasPdf = Array.from({ length: paginas }, (_, indice) => `${String(indice + 5)} 0 R`);
  const contenido = escaneado ? "0 0 100 100 re f" : texto;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${paginasPdf.join(" ")}] /Count ${String(paginas)} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${String(contenido.length)} >>\nstream\n${contenido}\nendstream`,
    ...paginasPdf.map(() => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>"),
  ];
  let referencias = "";
  if (titulo !== undefined) {
    objetos.push(`<< /Title (${titulo}) >>`);
    referencias += ` /Info ${String(objetos.length)} 0 R`;
  }
  if (cifrado) {
    const relleno = "00".repeat(32);
    objetos.push(`<< /Filter /Standard /V 1 /R 2 /O <${relleno}> /U <${relleno}> /P -4 >>`);
    referencias += ` /Encrypt ${String(objetos.length)} 0 R /ID [<0001> <0001>]`;
  }
  return serializarPdf(objetos, referencias);
}

export function pdfSinteticoEtiquetado(): Buffer {
  const contenido = [
    `/P << /MCID 0 >> BDC\n${texto}\nEMC`,
    "/TD << /MCID 1 >> BDC BT /F1 10 Tf 50 610 Td (Celda de la tabla) Tj ET EMC",
    "/Caption << /MCID 2 >> BDC BT /F1 10 Tf 50 590 Td (Pie de la foto) Tj ET EMC",
  ].join("\n");
  return serializarPdf([
    "<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 6 0 R /MarkInfo << /Marked true >> >>",
    "<< /Type /Pages /Kids [5 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${String(contenido.length)} >>\nstream\n${contenido}\nendstream`,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R /StructParents 0 >>",
    "<< /Type /StructTreeRoot /K [7 0 R 8 0 R 10 0 R] /ParentTree 12 0 R >>",
    "<< /Type /StructElem /S /P /P 6 0 R /Pg 5 0 R /K 0 >>",
    "<< /Type /StructElem /S /Table /P 6 0 R /Pg 5 0 R /K 9 0 R >>",
    "<< /Type /StructElem /S /TD /P 8 0 R /Pg 5 0 R /K 1 >>",
    "<< /Type /StructElem /S /Figure /P 6 0 R /Pg 5 0 R /K 11 0 R >>",
    "<< /Type /StructElem /S /Caption /P 10 0 R /Pg 5 0 R /K 2 >>",
    "<< /Nums [0 [7 0 R 9 0 R 11 0 R]] >>",
  ]);
}

export function pdfSinteticoDeTamano(bytes: number): Buffer {
  const original = pdfSintetico().toString("ascii");
  const xref = original.indexOf("xref");
  const grande = Buffer.alloc(bytes, 0x20);
  const final = original.slice(xref).replace(/\nstartxref\n\d+\n/, "\nstartxref\n0000000000\n");
  const inicio = bytes - Buffer.byteLength(final);
  const actualizado = final.replace(/\nstartxref\n\d+\n/, `\nstartxref\n${String(inicio).padStart(10, "0")}\n`);
  grande.write(original.slice(0, xref));
  grande.write("%", xref);
  grande.write("\n", inicio - 1);
  grande.write(actualizado, inicio);
  return grande;
}

function serializarPdf(objetos: readonly string[], referencias = ""): Buffer {
  let archivo = "%PDF-1.4\n";
  const posiciones = objetos.map((objeto, indice) => {
    const posicion = archivo.length;
    archivo += `${String(indice + 1)} 0 obj\n${objeto}\nendobj\n`;
    return `${String(posicion).padStart(10, "0")} 00000 n \n`;
  });
  const indice = archivo.length;
  archivo += `xref\n0 ${String(objetos.length + 1)}\n0000000000 65535 f \n${posiciones.join("")}`;
  archivo += `trailer\n<< /Size ${String(objetos.length + 1)} /Root 1 0 R${referencias} >>\nstartxref\n${String(indice)}\n%%EOF\n`;
  return Buffer.from(archivo, "ascii");
}
