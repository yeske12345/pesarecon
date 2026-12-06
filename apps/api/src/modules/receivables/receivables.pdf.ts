import {
  A4_LANDSCAPE,
  A4_PORTRAIT,
  DEFAULT_PDF_ACCENT,
  buildPdfDocument,
  pdfDrawText,
  pdfFillRect,
  pdfMixWithWhite,
  pdfStrokeLine,
  pdfTruncate,
  wrapPdfText,
  type PdfPageSize,
} from "../../lib/pdf-document.js";
import { formatMinorUnits } from "./receivables.domain.js";
import type { CustomerStatementDto, InvoicePdfData } from "./receivables.service.js";

interface FlowLine {
  height: number;
  render: (top: number) => string;
}

const INVOICE: PdfPageSize = A4_PORTRAIT;
const STATEMENT: PdfPageSize = A4_LANDSCAPE;
const MARGIN = 36;

function accentOf(value: string | null | undefined): string {
  return value && /^#[0-9A-Fa-f]{6}$/.test(value) ? value : DEFAULT_PDF_ACCENT;
}

function moneyPlain(value: string): string {
  const minor = BigInt(value || "0");
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const major = (absolute / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${major}.${(absolute % 100n).toString().padStart(2, "0")}`;
}

function statusLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function textLine(text: string, options: { size?: number; font?: "F1" | "F2"; color?: string; height?: number; x?: number } = {}): FlowLine {
  const size = options.size ?? 9;
  return {
    height: options.height ?? Math.max(12, size + 5),
    render: (top) => pdfDrawText(options.x ?? MARGIN, top - size - 3, text, size, options.font ?? "F1", options.color ?? "#243640"),
  };
}

function ruleLine(right = INVOICE.width - MARGIN, color = "#DCE5E8"): FlowLine {
  return {
    height: 10,
    render: (top) => pdfStrokeLine(MARGIN, top - 5, right, top - 5, color),
  };
}

function paginate(
  lines: FlowLine[],
  page: PdfPageSize,
  options: { firstTop: number; continuationTop: number; bottom: number; header: (pageIndex: number) => string; footer: (pageIndex: number, pageCount: number) => string }
): Buffer {
  const streams: string[] = [];
  let stream = options.header(0);
  let y = options.firstTop;
  for (const line of lines) {
    if (y - line.height < options.bottom) {
      streams.push(stream);
      stream = options.header(streams.length);
      y = options.continuationTop;
    }
    stream += line.render(y);
    y -= line.height;
  }
  streams.push(stream);
  return buildPdfDocument(
    streams.map((content, index) => `${content}${options.footer(index, streams.length)}`),
    page
  );
}

/* -------------------------------------------------------------- invoice PDF */

export function renderInvoicePdf(data: InvoicePdfData): Buffer {
  const { business, invoice, paymentAccounts, payments } = data;
  const accent = accentOf(business.branding.accentColor);
  const page = INVOICE;
  const W = page.width;
  const H = page.height;
  const RIGHT = W - MARGIN;

  const header = (pageIndex: number): string => {
    let stream = "";
    if (pageIndex === 0) {
      stream += pdfFillRect(0, H - 132, W, 132, accent);
      stream += pdfDrawText(MARGIN, H - 34, pdfTruncate(business.name.toUpperCase(), 58), 9, "F2", pdfMixWithWhite(accent, 0.8));
      stream += pdfDrawText(MARGIN, H - 66, "INVOICE", 24, "F2", "#FFFFFF");
      stream += pdfDrawText(MARGIN, H - 90, invoice.invoiceNumber, 12, "F2", "#FFFFFF");
      stream += pdfDrawText(RIGHT - 210, H - 34, `Issue date: ${invoice.issueDate}`, 8, "F1", "#E0ECEF");
      stream += pdfDrawText(RIGHT - 210, H - 50, `Due date: ${invoice.dueDate ?? "Not set"}`, 8, "F1", "#E0ECEF");
      stream += pdfDrawText(RIGHT - 210, H - 66, `Status: ${statusLabel(invoice.status)}`, 8, "F1", "#E0ECEF");
      stream += pdfDrawText(RIGHT - 210, H - 82, `Currency: ${invoice.currency}`, 8, "F1", "#E0ECEF");
    } else {
      stream += pdfFillRect(0, H - 62, W, 62, accent);
      stream += pdfDrawText(MARGIN, H - 30, `INVOICE ${invoice.invoiceNumber}`, 12, "F2", "#FFFFFF");
      stream += pdfDrawText(RIGHT - 150, H - 30, "CONTINUED", 8, "F2", pdfMixWithWhite(accent, 0.75));
    }
    return stream;
  };

  const lines: FlowLine[] = [];
  lines.push(textLine("BILLED TO", { size: 8, font: "F2", color: "#637780", height: 16 }));
  lines.push(textLine(invoice.customerName ?? "Customer not linked", { size: 12, font: "F2", height: 18 }));
  if (invoice.customerPhone) lines.push(textLine(invoice.customerPhone, { size: 9, color: "#52666F" }));
  if (invoice.customerEmail) lines.push(textLine(invoice.customerEmail, { size: 9, color: "#52666F" }));
  lines.push({ height: 10, render: () => "" });

  lines.push(textLine("DESCRIPTION", { size: 8, font: "F2", color: "#637780", height: 16 }));
  const descriptionLines = wrapPdfText(invoice.description?.trim() || "No description was recorded for this invoice.", 92);
  for (const line of descriptionLines) lines.push(textLine(line || " ", { size: 9, height: 13 }));
  lines.push({ height: 12, render: () => "" });

  const summaryRow = (label: string, value: string, bold = false): FlowLine => ({
    height: 20,
    render: (top) => {
      let stream = pdfDrawText(MARGIN, top - 13, label, bold ? 10 : 9, bold ? "F2" : "F1", "#263A42");
      stream += pdfDrawText(RIGHT - 170, top - 13, value, bold ? 10 : 9, bold ? "F2" : "F1", "#263A42");
      return stream;
    },
  });
  lines.push(summaryRow("Invoice total", formatMinorUnits(invoice.amountDueMinor, invoice.currency)));
  lines.push(summaryRow("Paid / allocated", formatMinorUnits(invoice.paidMinor, invoice.currency)));
  lines.push(summaryRow("Outstanding", formatMinorUnits(invoice.outstandingMinor, invoice.currency), true));
  lines.push({ height: 12, render: () => "" });

  lines.push(textLine("PAYMENT DETAILS", { size: 8, font: "F2", color: "#637780", height: 16 }));
  if (invoice.paymentReference) lines.push(textLine(`Payment reference: ${invoice.paymentReference}`, { size: 9 }));
  if (paymentAccounts.length === 0) {
    lines.push(textLine("No payment account is recorded for this business. Contact the business for payment instructions.", { size: 9, color: "#52666F" }));
  } else {
    for (const account of paymentAccounts) {
      const label = account.accountType === "PAYBILL" ? "M-Pesa Paybill" : account.accountType === "TILL" ? "M-Pesa Till" : account.accountType === "POCHI" ? "M-Pesa Pochi" : account.displayName ?? "Payment account";
      const suffix = account.displayName && account.accountType !== "OTHER" ? ` (${account.displayName})` : "";
      const reference = invoice.paymentReference || invoice.invoiceNumber;
      for (const line of wrapPdfText(`${label}: ${account.accountIdentifier}${suffix}. Use ${reference} as the account reference.`, 92)) {
        lines.push(textLine(line, { size: 9 }));
      }
    }
  }
  lines.push({ height: 12, render: () => "" });

  lines.push(textLine("PAYMENTS RECEIVED", { size: 8, font: "F2", color: "#637780", height: 16 }));
  if (payments.length === 0) {
    lines.push(textLine("No payment has been allocated to this invoice yet.", { size: 9, color: "#52666F" }));
  } else {
    for (const payment of payments) {
      const occurred = payment.occurredAt.toISOString().slice(0, 10);
      const receipt = payment.receiptCode ?? "Payment";
      const reversed = BigInt(payment.reversedMinor) > 0n ? ` (after ${formatMinorUnits(payment.reversedMinor, invoice.currency)} reversed)` : "";
      lines.push(textLine(`${occurred}  ${receipt}  ${formatMinorUnits(payment.amountMinor, invoice.currency)}${reversed}`, { size: 9 }));
    }
  }
  lines.push({ height: 16, render: () => "" });
  lines.push(ruleLine());
  lines.push(textLine("This invoice reflects the description and total recorded in Ujumu. Amounts are in integer minor units and shown in the invoice currency.", { size: 8, color: "#637780" }));
  if (business.registrationNumber) lines.push(textLine(`Business registration: ${business.registrationNumber}`, { size: 8, color: "#637780" }));

  return paginate(lines, page, {
    firstTop: H - 156,
    continuationTop: H - 78,
    bottom: 58,
    header,
    footer: (index, count) => {
      let stream = pdfStrokeLine(MARGIN, 42, RIGHT, 42, "#DCE5E8");
      stream += pdfDrawText(MARGIN, 27, pdfTruncate(business.branding.footerNote ?? "CONFIDENTIAL - contains business financial information", 110), 7, "F1", "#667A82");
      stream += pdfDrawText(RIGHT - 80, 27, `Page ${index + 1} of ${count}`, 7, "F2", "#52666F");
      return stream;
    },
  });
}

/* ------------------------------------------------------------ statement PDF */

export function renderStatementPdf(dto: CustomerStatementDto): Buffer {
  const accent = DEFAULT_PDF_ACCENT;
  const page = STATEMENT;
  const W = page.width;
  const H = page.height;
  const RIGHT = W - MARGIN;
  const period = dto.range.from && dto.range.to ? `${dto.range.from} to ${dto.range.to}` : dto.range.from ? `From ${dto.range.from}` : dto.range.to ? `Through ${dto.range.to}` : "All time";

  const columns = [
    { key: "date", label: "DATE", x: MARGIN, width: 70 },
    { key: "type", label: "TYPE", x: MARGIN + 70, width: 80 },
    { key: "reference", label: "REFERENCE", x: MARGIN + 150, width: 110 },
    { key: "description", label: "DESCRIPTION", x: MARGIN + 260, width: 300 },
    { key: "debit", label: "DEBIT", x: MARGIN + 560, width: 70 },
    { key: "credit", label: "CREDIT", x: MARGIN + 630, width: 70 },
    { key: "balance", label: "BALANCE", x: MARGIN + 700, width: 70 },
  ] as const;

  const header = (pageIndex: number): string => {
    let stream = "";
    if (pageIndex === 0) {
      stream += pdfFillRect(0, H - 92, W, 92, accent);
      stream += pdfDrawText(MARGIN, H - 28, pdfTruncate(dto.business.name.toUpperCase(), 60), 9, "F2", pdfMixWithWhite(accent, 0.8));
      stream += pdfDrawText(MARGIN, H - 54, "CUSTOMER ACCOUNT STATEMENT", 18, "F2", "#FFFFFF");
      stream += pdfDrawText(MARGIN, H - 74, `Customer: ${dto.customer.name}`, 9, "F1", "#E0ECEF");
      stream += pdfDrawText(RIGHT - 250, H - 28, `Period: ${period}`, 8, "F1", "#E0ECEF");
      stream += pdfDrawText(RIGHT - 250, H - 44, `Currency: ${dto.business.currency}`, 8, "F1", "#E0ECEF");
      stream += pdfDrawText(RIGHT - 250, H - 60, `Generated: ${dto.generatedAt.slice(0, 19).replace("T", " ")} UTC`, 7, "F1", "#E0ECEF");
    } else {
      stream += pdfFillRect(0, H - 48, W, 48, accent);
      stream += pdfDrawText(MARGIN, H - 28, `STATEMENT ${dto.customer.name} - CONTINUED`, 10, "F2", "#FFFFFF");
    }
    return stream;
  };

  const lines: FlowLine[] = [];
  const summary = (label: string, value: string, bold = false): FlowLine => ({
    height: 16,
    render: (top) => pdfDrawText(MARGIN, top - 11, label, bold ? 9 : 8, bold ? "F2" : "F1", "#263A42") + pdfDrawText(MARGIN + 180, top - 11, value, bold ? 9 : 8, bold ? "F2" : "F1", "#263A42"),
  });
  lines.push(summary("Opening balance", moneyPlain(dto.openingBalanceMinor)));
  lines.push(summary("Debits in period", moneyPlain(dto.totalDebitsMinor)));
  lines.push(summary("Credits in period", moneyPlain(dto.totalCreditsMinor)));
  lines.push(summary("Closing balance", moneyPlain(dto.closingBalanceMinor), true));
  lines.push({ height: 12, render: () => "" });

  lines.push({
    height: 20,
    render: (top) => {
      let stream = pdfFillRect(MARGIN, top - 20, RIGHT - MARGIN, 20, "#E7F0F0");
      for (const column of columns) stream += pdfDrawText(column.x + 3, top - 14, column.label, 7, "F2", "#174653");
      return stream;
    },
  });

  if (dto.entries.length === 0) {
    lines.push({
      height: 28,
      render: (top) => pdfDrawText(MARGIN + 6, top - 18, "No statement entries were recorded for the selected period.", 9, "F1", "#637780"),
    });
  }

  dto.entries.forEach((entry, index) => {
    lines.push({
      height: 17,
      render: (top) => {
        let stream = index % 2 === 1 ? pdfFillRect(MARGIN, top - 17, RIGHT - MARGIN, 17, "#F7FAFA") : "";
        stream += pdfDrawText(columns[0].x + 3, top - 12, entry.occurredOn, 7, "F1", "#263A42");
        stream += pdfDrawText(columns[1].x + 3, top - 12, pdfTruncate(entry.kind.replaceAll("_", " "), 14), 7, "F1", "#263A42");
        stream += pdfDrawText(columns[2].x + 3, top - 12, pdfTruncate(entry.reference, 18), 7, "F1", "#263A42");
        stream += pdfDrawText(columns[3].x + 3, top - 12, pdfTruncate(entry.description, 55), 7, "F1", "#263A42");
        stream += pdfDrawText(columns[4].x + 3, top - 12, moneyPlain(entry.debitMinor), 7, "F1", "#263A42");
        stream += pdfDrawText(columns[5].x + 3, top - 12, moneyPlain(entry.creditMinor), 7, "F1", "#263A42");
        stream += pdfDrawText(columns[6].x + 3, top - 12, moneyPlain(entry.runningBalanceMinor), 7, "F1", "#263A42");
        return stream;
      },
    });
  });

  lines.push({ height: 18, render: () => "" });
  lines.push(ruleLine(RIGHT));
  lines.push(textLine("Balances are derived from non-void invoices, effective allocations and allocation reversals for this customer only. A negative balance means the customer is in credit.", { size: 8, color: "#637780" }));
  lines.push(textLine("This statement is an account summary, not a tax invoice.", { size: 8, color: "#637780" }));

  return paginate(lines, page, {
    firstTop: H - 112,
    continuationTop: H - 66,
    bottom: 48,
    header,
    footer: (index, count) => {
      let stream = pdfStrokeLine(MARGIN, 36, RIGHT, 36, "#DCE5E8");
      stream += pdfDrawText(MARGIN, 22, "CONFIDENTIAL - contains business financial information", 7, "F1", "#667A82");
      stream += pdfDrawText(RIGHT - 80, 22, `Page ${index + 1} of ${count}`, 7, "F2", "#52666F");
      return stream;
    },
  });
}
