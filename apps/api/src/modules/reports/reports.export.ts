import ExcelJS from "exceljs";
import type { ReportDataset, ReportFormat } from "./reports.service.js";
import { renderPdfReport } from "./reports.pdf.js";

export interface RenderedReport {
  buffer: Buffer;
  contentType: string;
  extension: ReportFormat;
}

function csvSafe(value: string | null): string {
  const raw = value ?? "";
  // Excel and LibreOffice may evaluate cells beginning with formula markers,
  // including when whitespace/control characters precede the marker.
  const protectedValue = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${protectedValue.replaceAll('"', '""')}"`;
}

function renderCsv(dataset: ReportDataset): Buffer {
  const header = dataset.columns.map((column) => csvSafe(column.header)).join(",");
  const rows = dataset.rows.map((row) => dataset.columns.map((column) => csvSafe(row[column.key] ?? null)).join(","));
  return Buffer.from(`\uFEFF${[header, ...rows].join("\r\n")}\r\n`, "utf8");
}

async function renderXlsx(dataset: ReportDataset): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Ujumu";
  workbook.subject = `${dataset.reportType} for ${dataset.businessName}`;
  workbook.title = `${dataset.reportType} Report`;
  workbook.created = new Date();
  const worksheet = workbook.addWorksheet("Report", { views: [{ state: "frozen", ySplit: 1 }] });
  worksheet.columns = dataset.columns.map((column) => ({ header: column.header, key: column.key, width: Math.min(Math.max(column.header.length + 3, 16), 36) }));
  for (const row of dataset.rows) {
    worksheet.addRow(dataset.columns.map((column) => row[column.key] ?? ""));
  }
  const header = worksheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164E63" } };
  header.height = 22;
  worksheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, worksheet.rowCount), column: Math.max(1, dataset.columns.length) } };
  for (let row = 2; row <= worksheet.rowCount; row += 1) {
    for (let column = 1; column <= dataset.columns.length; column += 1) {
      const cell = worksheet.getCell(row, column);
      cell.numFmt = "@";
      // Values are assigned only as strings. No imported value is interpreted as a formula.
      if (cell.value !== null && cell.value !== undefined) cell.value = String(cell.value);
    }
  }
  const output = await workbook.xlsx.writeBuffer();
  return Buffer.from(output);
}

export async function renderReportExport(dataset: ReportDataset, format: ReportFormat, options: { preparedBy?: string } = {}): Promise<RenderedReport> {
  if (format === "csv") return { buffer: renderCsv(dataset), contentType: "text/csv; charset=utf-8", extension: format };
  if (format === "pdf") return { buffer: renderPdfReport(dataset, options), contentType: "application/pdf", extension: format };
  return { buffer: await renderXlsx(dataset), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", extension: format };
}
