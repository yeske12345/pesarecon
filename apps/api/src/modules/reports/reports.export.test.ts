import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { renderReportExport } from "./reports.export.js";
import type { ReportDataset } from "./reports.service.js";

const dataset: ReportDataset = {
  businessId: "11111111-1111-4111-8111-111111111111",
  businessName: "Test Client",
  currency: "KES",
  reportType: "UNALLOCATED_PAYMENTS",
  periodLabel: "All time",
  columns: [{ key: "payer", header: "Payer" }, { key: "reference", header: "Reference" }, { key: "amount", header: "Amount" }],
  rows: [{ payer: "=HYPERLINK(\"https://bad.example\",\"click\")", reference: "+SUM(1,2)", amount: "KES 125.00" }, { payer: "Jane, Wanjiku", reference: "@SUM(A1:A2)", amount: "KES 0.01" }],
};

describe("report export rendering", () => {
  it("quotes CSV cells and neutralizes spreadsheet formula injection", async () => {
    const result = await renderReportExport(dataset, "csv");
    const csv = result.buffer.toString("utf8");
    expect(result.contentType).toBe("text/csv; charset=utf-8");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=HYPERLINK(");
    expect(csv).toContain("'+SUM(1,2)");
    expect(csv).toContain("'@SUM(A1:A2)");
    expect(csv).toContain('"Jane, Wanjiku"');
  });

  it("renders a paginated, branded PDF with the business and preparer identity", async () => {
    const result = await renderReportExport(dataset, "pdf", { preparedBy: "North Star Accountants" });
    const pdf = result.buffer.toString("ascii");
    expect(result.contentType).toBe("application/pdf");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("/Type /Catalog");
    expect(pdf).toContain("Test Client");
    expect(pdf).toContain("Prepared by: North Star Accountants");
    expect(pdf).toContain("KES 125.00");
    expect(pdf.endsWith("%%EOF\n")).toBe(true);
    const multiPage = await renderReportExport({ ...dataset, rows: Array.from({ length: 50 }, (_, index) => ({ payer: `Customer ${index + 1}`, reference: `INV-${index + 1}`, amount: "KES 100.00" })) }, "pdf");
    expect(multiPage.buffer.toString("ascii")).toContain("/Count 3");
  });

  it("creates a valid XLSX workbook with user values stored as text, not formulas", async () => {
    const result = await renderReportExport(dataset, "xlsx");
    expect(result.contentType).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(result.buffer.subarray(0, 2).toString("ascii")).toBe("PK");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(result.buffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const worksheet = workbook.getWorksheet("Report");
    expect(worksheet?.getCell("A2").value).toBe('=HYPERLINK("https://bad.example","click")');
    expect(worksheet?.getCell("A2").type).toBe(ExcelJS.ValueType.String);
    expect(worksheet?.getCell("B3").value).toBe("@SUM(A1:A2)");
  });
});
