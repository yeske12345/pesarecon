import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { ImportFileError, parseImportFile } from "./import-file-parser.js";

const limits = { maxRows: 100, maxColumns: 20 };

describe("import file parser", () => {
  it("parses CSV with a UTF-8 BOM, quoted commas and original row positions", async () => {
    const csv = Buffer.from('\uFEFFReceipt,Name,Amount\r\nQX123,"Moraa, Jane",1500\r\n\r\nQX124,Otieno,2000\r\n');
    const parsed = await parseImportFile(csv, "statement.csv", limits);
    expect(parsed).toMatchObject({
      format: "CSV",
      headers: ["Receipt", "Name", "Amount"],
      worksheetName: null,
      rows: [
        { rowNumber: 2, values: ["QX123", "Moraa, Jane", "1500"] },
        { rowNumber: 4, values: ["QX124", "Otieno", "2000"] },
      ],
    });
  });

  it("rejects a CSV without a usable header and data row", async () => {
    await expect(parseImportFile(Buffer.from("\n\n"), "empty.csv", limits)).rejects.toBeInstanceOf(ImportFileError);
  });

  it("enforces row and column limits before import persistence", async () => {
    await expect(parseImportFile(Buffer.from("A,B\n1,2\n3,4\n"), "many.csv", { maxRows: 1, maxColumns: 10 })).rejects.toMatchObject({ code: "ROW_LIMIT_EXCEEDED" });
    await expect(parseImportFile(Buffer.from("A,B,C\n1,2,3\n"), "wide.csv", { maxRows: 10, maxColumns: 2 })).rejects.toMatchObject({ code: "COLUMN_LIMIT_EXCEEDED" });
  });

  it("reads a single-sheet XLSX and preserves formula cells without evaluating them", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Transactions");
    sheet.addRow(["Receipt", "Amount", "Formula"]);
    sheet.addRow(["QX777", 2500, { formula: "SUM(B2:B2)", result: 2500 }]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const parsed = await parseImportFile(buffer, "statement.xlsx", limits);
    expect(parsed).toMatchObject({
      format: "XLSX",
      worksheetName: "Transactions",
      headers: ["Receipt", "Amount", "Formula"],
      rows: [{ rowNumber: 2, values: ["QX777", 2500, "=SUM(B2:B2)"] }],
    });
  });

  it("rejects XLSX archives whose declared expanded size is excessive", async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Transactions").addRows([["Receipt"], ["QX123"]]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const signature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    const centralDirectoryEntry = buffer.indexOf(signature);
    expect(centralDirectoryEntry).toBeGreaterThanOrEqual(0);
    buffer.writeUInt32LE(60 * 1024 * 1024, centralDirectoryEntry + 24);
    await expect(parseImportFile(buffer, "large-expanded.xlsx", limits)).rejects.toMatchObject({ code: "XLSX_EXPANSION_LIMIT" });
  });

  it("rejects workbooks with multiple worksheets rather than silently choosing one", async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("First").addRow(["A"]);
    workbook.addWorksheet("Second").addRow(["B"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    await expect(parseImportFile(buffer, "multi.xlsx", limits)).rejects.toMatchObject({ code: "MULTIPLE_WORKSHEETS" });
  });

  it("rejects unsupported extensions and malformed workbook bytes", async () => {
    await expect(parseImportFile(Buffer.from("data"), "statement.pdf", limits)).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });
    await expect(parseImportFile(Buffer.from("not a zip"), "statement.xlsx", limits)).rejects.toMatchObject({ code: "INVALID_XLSX" });
  });
});
