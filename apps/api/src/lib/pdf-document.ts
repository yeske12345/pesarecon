/**
 * Small dependency-free PDF primitives shared by document renderers.
 *
 * The project deliberately avoids a PDF library. Existing report rendering
 * keeps its own implementation; new documents use these helpers so that they
 * can be tested independently without changing released report output.
 */

export interface PdfPageSize {
  width: number;
  height: number;
}

export const A4_LANDSCAPE: PdfPageSize = { width: 842, height: 595 };
export const A4_PORTRAIT: PdfPageSize = { width: 595, height: 842 };

export const DEFAULT_PDF_ACCENT = "#123D4A";

export function safePdfText(value: unknown): string {
  return String(value ?? "")
    .replaceAll("•", "*")
    .replaceAll("–", "-")
    .replaceAll("—", "-")
    .replaceAll("’", "'")
    .replaceAll("‘", "'")
    .replaceAll("“", '"')
    .replaceAll("”", '"')
    .replaceAll("…", "...")
    .replace(/[^\x20-\x7E]/g, "?");
}

export function escapePdfText(value: unknown): string {
  return safePdfText(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

export function pdfRgb(hex: string): [number, number, number] {
  const clean = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.slice(1) : DEFAULT_PDF_ACCENT.slice(1);
  return [0, 2, 4].map(
    (offset) => Number.parseInt(clean.slice(offset, offset + 2), 16) / 255
  ) as [number, number, number];
}

export function pdfMixWithWhite(hex: string, whiteRatio: number): string {
  const [r, g, b] = pdfRgb(hex);
  const mix = (value: number) => Math.round((value * (1 - whiteRatio) + whiteRatio) * 255);
  return `#${[mix(r), mix(g), mix(b)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

export function pdfFillRect(
  x: number,
  y: number,
  width: number,
  height: number,
  color: string
): string {
  const [r, g, b] = pdfRgb(color);
  return `q ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg ${x} ${y} ${width} ${height} re f Q\n`;
}

export function pdfStrokeLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = "#DCE5E8",
  width = 0.45
): string {
  const [r, g, b] = pdfRgb(color);
  return `q ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S Q\n`;
}

export function pdfDrawText(
  x: number,
  y: number,
  text: unknown,
  size = 8,
  font: "F1" | "F2" = "F1",
  color = "#243640"
): string {
  const [r, g, b] = pdfRgb(color);
  return `BT /${font} ${size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET\n`;
}

export function pdfTruncate(value: unknown, maxChars: number): string {
  const text = safePdfText(value);
  if (text.length <= maxChars) return text;
  if (maxChars <= 1) return ".";
  return `${text.slice(0, maxChars - 1)}...`;
}

/** Greedy word wrapping for plain text blocks. Long words are hard-split. */
export function wrapPdfText(value: unknown, maxChars: number): string[] {
  const text = safePdfText(value);
  if (!text) return [];
  const limit = Math.max(8, maxChars);
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of paragraph.split(/\s+/)) {
      let remaining = word;
      while (remaining.length > limit) {
        if (current) {
          lines.push(current);
          current = "";
        }
        lines.push(remaining.slice(0, limit));
        remaining = remaining.slice(limit);
      }
      const candidate = current ? `${current} ${remaining}` : remaining;
      if (candidate.length <= limit) current = candidate;
      else {
        if (current) lines.push(current);
        current = remaining;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Build a valid single-font-pair PDF from page content streams. */
export function buildPdfDocument(streams: string[], page: PdfPageSize): Buffer {
  const objects: string[] = [];
  const pageIds = streams.map((_stream, index) => 5 + index * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${streams.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

  streams.forEach((stream, index) => {
    const pageId = pageIds[index]!;
    const contentId = pageId + 1;
    const length = Buffer.byteLength(stream, "ascii");
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${length} >>\nstream\n${stream}endstream`;
  });

  let output = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(output, "ascii");
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output, "ascii");
  output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(output, "ascii");
}
