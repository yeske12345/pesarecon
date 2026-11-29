import ExcelJS from "exceljs";
import { parse as parseCsv } from "csv-parse/sync";
import { extname } from "node:path";

export type ImportFileFormat = "CSV" | "XLSX";
export type ImportCellValue = string | number | boolean | null;
export interface ParsedImportRow { rowNumber: number; values: ImportCellValue[]; }
export interface ParsedImportFile {
  format: ImportFileFormat;
  headers: string[];
  worksheetName: string | null;
  rows: ParsedImportRow[];
}
export interface ImportParserLimits { maxRows: number; maxColumns: number; maxExpandedBytes?: number; }

export type ImportFileErrorCode =
  | "UNSUPPORTED_FILE_TYPE"
  | "INVALID_CSV"
  | "INVALID_XLSX"
  | "MULTIPLE_WORKSHEETS"
  | "EMPTY_IMPORT"
  | "INVALID_HEADER"
  | "ROW_LIMIT_EXCEEDED"
  | "COLUMN_LIMIT_EXCEEDED"
  | "XLSX_EXPANSION_LIMIT";

export class ImportFileError extends Error {
  constructor(readonly code: ImportFileErrorCode, message: string) {
    super(message);
    this.name = "ImportFileError";
  }
}

function isBlankRow(values: ImportCellValue[]): boolean {
  return values.every((value) => value === null || (typeof value === "string" && value.trim() === ""));
}

function normalizeHeaders(values: ImportCellValue[]): string[] {
  const headers = values.map((value, index) => {
    const header = value === null ? "" : String(value).trim();
    return header || `Column ${index + 1}`;
  });
  if (headers.every((header) => /^Column \d+$/.test(header))) {
    throw new ImportFileError("INVALID_HEADER", "The first row must contain column headings.");
  }
  return headers;
}

function enforceColumnLimit(rows: ImportCellValue[][], maxColumns: number): void {
  if (rows.some((row) => row.length > maxColumns)) {
    throw new ImportFileError("COLUMN_LIMIT_EXCEEDED", `The file exceeds the ${maxColumns}-column limit.`);
  }
}

function enforceRowLimit(rowCount: number, maxRows: number): void {
  if (rowCount > maxRows) {
    throw new ImportFileError("ROW_LIMIT_EXCEEDED", `The file exceeds the ${maxRows.toLocaleString()}-row limit.`);
  }
}

function csvCell(value: unknown): ImportCellValue {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return String(value);
}

function parseCsvFile(buffer: Buffer, limits: ImportParserLimits): ParsedImportFile {
  if (buffer.includes(0)) {
    throw new ImportFileError("INVALID_CSV", "The CSV file contains binary data.");
  }
  let records: unknown[][];
  try {
    records = parseCsv(buffer, {
      bom: true,
      skip_empty_lines: false,
      relax_column_count: true,
      max_record_size: 100_000,
      trim: false,
    }) as unknown[][];
  } catch {
    throw new ImportFileError("INVALID_CSV", "The CSV file could not be parsed. Check its quoting and delimiters.");
  }
  if (records.length < 2) {
    throw new ImportFileError("EMPTY_IMPORT", "The file must contain a header row and at least one transaction row.");
  }
  const values = records.map((record) => record.map(csvCell));
  enforceRowLimit(values.length - 1, limits.maxRows);
  enforceColumnLimit(values, limits.maxColumns);
  const headers = normalizeHeaders(values[0] ?? []);
  const rows = values.slice(1).flatMap((row, index) => isBlankRow(row) ? [] : [{ rowNumber: index + 2, values: row }]);
  if (rows.length === 0) throw new ImportFileError("EMPTY_IMPORT", "The file does not contain any non-empty data rows.");
  return { format: "CSV", headers, worksheetName: null, rows };
}

function xlsxCell(value: ExcelJS.CellValue): ImportCellValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if ("formula" in value) return `=${value.formula}`;
  if ("sharedFormula" in value) return `=${value.sharedFormula}`;
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("text" in value) return value.text;
  if ("error" in value) return value.error;
  return String(value);
}

function inspectXlsxArchive(buffer: Buffer, maxExpandedBytes: number): void {
  const endSignature = 0x06054b50;
  const centralSignature = 0x02014b50;
  const searchStart = Math.max(0, buffer.length - 65_557);
  let endOffset = -1;
  for (let offset = buffer.length - 22; offset >= searchStart; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== endSignature) continue;
    const commentLength = buffer.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === buffer.length) { endOffset = offset; break; }
  }
  if (endOffset < 0) throw new ImportFileError("INVALID_XLSX", "The XLSX archive directory is missing or damaged.");
  const diskNumber = buffer.readUInt16LE(endOffset + 4);
  const directoryDisk = buffer.readUInt16LE(endOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(endOffset + 8);
  const entryCount = buffer.readUInt16LE(endOffset + 10);
  const directorySize = buffer.readUInt32LE(endOffset + 12);
  const directoryOffset = buffer.readUInt32LE(endOffset + 16);
  if (diskNumber !== 0 || directoryDisk !== 0 || entriesOnDisk !== entryCount || entryCount === 0xffff || entryCount > 1_000 || directoryOffset + directorySize > endOffset) {
    throw new ImportFileError("INVALID_XLSX", "The XLSX archive uses an unsupported or invalid ZIP structure.");
  }
  let cursor = directoryOffset;
  let expandedBytes = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > directoryOffset + directorySize || buffer.readUInt32LE(cursor) !== centralSignature) {
      throw new ImportFileError("INVALID_XLSX", "The XLSX archive contains an invalid directory entry.");
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const filenameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    if ((flags & 1) !== 0 || compressedSize === 0xffff_ffff || uncompressedSize === 0xffff_ffff) {
      throw new ImportFileError("INVALID_XLSX", "Encrypted and ZIP64 workbooks are not supported.");
    }
    expandedBytes += uncompressedSize;
    if (expandedBytes > maxExpandedBytes || (uncompressedSize > 1_048_576 && compressedSize > 0 && uncompressedSize / compressedSize > 100)) {
      throw new ImportFileError("XLSX_EXPANSION_LIMIT", "The XLSX workbook expands beyond the safe processing limit.");
    }
    cursor += 46 + filenameLength + extraLength + commentLength;
  }
  if (cursor > directoryOffset + directorySize) {
    throw new ImportFileError("INVALID_XLSX", "The XLSX archive directory is inconsistent.");
  }
}

async function parseXlsxFile(buffer: Buffer, limits: ImportParserLimits): Promise<ParsedImportFile> {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new ImportFileError("INVALID_XLSX", "The XLSX file is not a valid ZIP-based workbook.");
  }
  inspectXlsxArchive(buffer, limits.maxExpandedBytes ?? 50 * 1_024 * 1_024);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Buffer.from(buffer) as unknown as Parameters<typeof workbook.xlsx.load>[0], { ignoreNodes: ["dataValidations", "conditionalFormatting", "extLst"] });
  } catch {
    throw new ImportFileError("INVALID_XLSX", "The XLSX workbook is damaged or cannot be read.");
  }
  const worksheets = workbook.worksheets.filter((sheet) => sheet.rowCount > 0);
  if (worksheets.length > 1) {
    throw new ImportFileError("MULTIPLE_WORKSHEETS", "This beta accepts one worksheet per file. Export the statement worksheet separately.");
  }
  const worksheet = worksheets[0];
  if (!worksheet || worksheet.rowCount < 2) {
    throw new ImportFileError("EMPTY_IMPORT", "The workbook must contain a header row and at least one transaction row.");
  }
  enforceRowLimit(worksheet.rowCount - 1, limits.maxRows);
  const sourceRows: ImportCellValue[][] = [];
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const values = Array.from({ length: row.cellCount }, (_, index) => xlsxCell(row.getCell(index + 1).value));
    sourceRows.push(values);
  }
  enforceColumnLimit(sourceRows, limits.maxColumns);
  const headers = normalizeHeaders(sourceRows[0] ?? []);
  const rows = sourceRows.slice(1).flatMap((values, index) => isBlankRow(values) ? [] : [{ rowNumber: index + 2, values }]);
  if (rows.length === 0) throw new ImportFileError("EMPTY_IMPORT", "The workbook does not contain any non-empty data rows.");
  return { format: "XLSX", headers, worksheetName: worksheet.name, rows };
}

export async function parseImportFile(buffer: Buffer, filename: string, limits: ImportParserLimits): Promise<ParsedImportFile> {
  const extension = extname(filename).toLowerCase();
  if (extension === ".csv") return parseCsvFile(buffer, limits);
  if (extension === ".xlsx") return parseXlsxFile(buffer, limits);
  throw new ImportFileError("UNSUPPORTED_FILE_TYPE", "Only CSV and XLSX files are supported.");
}
