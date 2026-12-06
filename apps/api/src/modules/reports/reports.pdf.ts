import type { ReportDataset } from "./reports.service.js";

const PAGE_WIDTH = 842;
const PAGE_HEIGHT = 595;
const LEFT = 36;
const RIGHT = 36;
const CONTENT_WIDTH = PAGE_WIDTH - LEFT - RIGHT;
const TABLE_TOP = 470;
const TABLE_BOTTOM = 56;
const HEADER_HEIGHT = 22;
const ROW_HEIGHT = 18;

const REPORT_TITLES: Record<ReportDataset["reportType"], string> = {
  SUMMARY: "Reconciliation Summary Report",
  OUTSTANDING_INVOICES: "Outstanding Invoices Ledger",
  UNALLOCATED_PAYMENTS: "Unallocated Payments Register",
  AUDIT_ACTIVITY: "Audit Activity Trail",
};

function safeText(value: unknown): string {
  return String(value ?? "")
    .replaceAll("•", "*")
    .replaceAll("–", "-")
    .replaceAll("—", "-")
    .replaceAll("’", "'")
    .replaceAll("“", '"')
    .replaceAll("”", '"')
    .replace(/[^\x20-\x7E]/g, "?");
}

function escapePdf(value: unknown): string {
  return safeText(value).replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function rgb(hex: string): [number, number, number] {
  const clean = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.replace("#", "") : "123D4A";
  return [0, 2, 4].map((offset) => Number.parseInt(clean.slice(offset, offset + 2), 16) / 255) as [number, number, number];
}

function mixWithWhite(hex: string, whiteRatio: number): string {
  const [r, g, b] = rgb(hex);
  const mix = (value: number) => Math.round((value * (1 - whiteRatio) + whiteRatio) * 255);
  return `#${[mix(r), mix(g), mix(b)].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function fillRect(x: number, y: number, width: number, height: number, color: string): string {
  const [r, g, b] = rgb(color);
  return `q ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg ${x} ${y} ${width} ${height} re f Q\n`;
}

function strokeLine(x1: number, y1: number, x2: number, y2: number, color = "#DCE5E8"): string {
  const [r, g, b] = rgb(color);
  return `q ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG 0.45 w ${x1} ${y1} m ${x2} ${y2} l S Q\n`;
}

function drawText(x: number, y: number, text: unknown, size = 8, font = "F1", color = "#243640"): string {
  const [r, g, b] = rgb(color);
  return `BT /${font} ${size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdf(text)}) Tj ET\n`;
}

function truncate(value: unknown, maxChars: number): string {
  const text = safeText(value);
  if (text.length <= maxChars) return text;
  return maxChars <= 1 ? "…" : `${text.slice(0, maxChars - 1)}…`;
}

function columnWidths(dataset: ReportDataset): number[] {
  if (dataset.columns.length === 0) return [];
  const weights = dataset.columns.map((column) => {
    const sample = dataset.rows.slice(0, 80).map((row) => safeText(row[column.key]).length);
    const max = Math.max(column.header.length, ...sample, 10);
    return Math.min(34, Math.max(12, max));
  });
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map((weight) => (weight / total) * CONTENT_WIDTH);
}

function makePage(dataset: ReportDataset, pageRows: Array<Record<string, string | null>>, pageNumber: number, pageCount: number, preparedBy?: string): string {
  const accent = dataset.branding?.accentColor ?? "#123D4A";
  const practiceName = dataset.branding?.practiceName ?? "Ujumu";
  const footerNote = dataset.branding?.footerNote;
  let stream = "";
  stream += fillRect(0, PAGE_HEIGHT - 112, PAGE_WIDTH, 112, accent);
  stream += fillRect(LEFT, PAGE_HEIGHT - 8, 72, 3, mixWithWhite(accent, 0.55));
  stream += drawText(LEFT, 566, `${truncate(practiceName.toUpperCase(), 54)}  /  FINANCIAL REPORTING`, 8, "F2", mixWithWhite(accent, 0.78));
  stream += drawText(LEFT, 540, REPORT_TITLES[dataset.reportType], 18, "F2", "#FFFFFF");
  stream += drawText(LEFT, 518, dataset.businessName, 11, "F2", "#FFFFFF");
  const period = `Period: ${safeText(dataset.periodLabel)}`;
  stream += drawText(560, 565, period, 8, "F1", "#E0ECEF");
  stream += drawText(560, 549, `Currency: ${dataset.currency}`, 8, "F1", "#E0ECEF");
  stream += drawText(560, 533, `Generated: ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`, 7, "F1", "#E0ECEF");
  if (preparedBy?.trim()) stream += drawText(LEFT, 500, `Prepared by: ${truncate(preparedBy.trim(), 90)}`, 8, "F1", "#D4E5E8");
  if (pageNumber > 1) stream += drawText(PAGE_WIDTH - RIGHT - 90, 500, "CONTINUED", 7, "F2", "#B8D7D0");

  const widths = columnWidths(dataset);
  let x = LEFT;
  const headerY = TABLE_TOP - HEADER_HEIGHT;
  stream += fillRect(LEFT, headerY, CONTENT_WIDTH, HEADER_HEIGHT, "#E7F0F0");
  dataset.columns.forEach((column, index) => {
    const width = widths[index] ?? 0;
    stream += drawText(x + 6, headerY + 7, truncate(column.header, Math.max(5, Math.floor((width - 10) / 4.1))), 7, "F2", "#174653");
    x += width;
  });
  stream += strokeLine(LEFT, headerY, PAGE_WIDTH - RIGHT, headerY, "#B8CDD0");

  if (pageRows.length === 0) {
    stream += drawText(LEFT + 8, headerY - 28, "No records were found for the selected report period.", 9, "F1", "#637780");
  } else {
    pageRows.forEach((row, rowIndex) => {
      const rowTop = headerY - rowIndex * ROW_HEIGHT;
      const rowBottom = rowTop - ROW_HEIGHT;
      if (rowIndex % 2 === 1) stream += fillRect(LEFT, rowBottom, CONTENT_WIDTH, ROW_HEIGHT, "#F7FAFA");
      let cellX = LEFT;
      dataset.columns.forEach((column, columnIndex) => {
        const width = widths[columnIndex] ?? 0;
        const maxChars = Math.max(4, Math.floor((width - 10) / 4.0));
        stream += drawText(cellX + 6, rowBottom + 6, truncate(row[column.key], maxChars), 7.2, "F1", "#263A42");
        cellX += width;
      });
      stream += strokeLine(LEFT, rowBottom, PAGE_WIDTH - RIGHT, rowBottom, "#E7ECEE");
    });
  }

  stream += strokeLine(LEFT, 42, PAGE_WIDTH - RIGHT, 42, "#DCE5E8");
  stream += drawText(LEFT, 27, footerNote ? `CONFIDENTIAL  |  ${truncate(footerNote, 120)}` : "CONFIDENTIAL  |  Contains business financial information", 7, "F1", "#667A82");
  stream += drawText(PAGE_WIDTH - RIGHT - 100, 27, `Page ${pageNumber} of ${pageCount}`, 7, "F2", "#52666F");
  return stream;
}

function buildPdf(streams: string[]): Buffer {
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
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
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

export function renderPdfReport(dataset: ReportDataset, options: { preparedBy?: string } = {}): Buffer {
  const rowsPerPage = Math.floor((TABLE_TOP - TABLE_BOTTOM - HEADER_HEIGHT) / ROW_HEIGHT);
  const chunks: Array<Array<Record<string, string | null>>> = [];
  for (let offset = 0; offset < dataset.rows.length; offset += rowsPerPage) {
    chunks.push(dataset.rows.slice(offset, offset + rowsPerPage));
  }
  if (chunks.length === 0) chunks.push([]);
  const streams = chunks.map((rows, index) => makePage(dataset, rows, index + 1, chunks.length, options.preparedBy));
  return buildPdf(streams);
}
