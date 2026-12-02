import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ImportsPage } from "./ImportsPage";

const mocks = vi.hoisted(() => ({
  usePaymentAccounts: vi.fn(), useImportBatches: vi.fn(), useUploadStatement: vi.fn(),
  useImportDetails: vi.fn(), useCancelImport: vi.fn(), useValidateImport: vi.fn(), useConfirmImport: vi.fn(), useResolvePotentialDuplicate: vi.fn(),
}));
vi.mock("@/hooks/use-business-context", () => ({ useBusinessContext: () => ({ selectedBusiness: { id: "business-1", name: "Test Client" }, selectedBusinessId: "business-1" }) }));
vi.mock("@/features/businesses/hooks/use-payment-accounts", () => ({ usePaymentAccounts: mocks.usePaymentAccounts }));
vi.mock("../hooks/use-import-batches", () => ({
  useImportBatches: mocks.useImportBatches, useUploadStatement: mocks.useUploadStatement,
  useImportDetails: mocks.useImportDetails, useCancelImport: mocks.useCancelImport, useValidateImport: mocks.useValidateImport, useConfirmImport: mocks.useConfirmImport, useResolvePotentialDuplicate: mocks.useResolvePotentialDuplicate,
}));

const batch = { id: "batch-1", businessId: "business-1", paymentAccountId: "account-1", importType: "MPESA_TRANSACTIONS" as const, originalFilename: "statement.csv", fileSizeBytes: 25, status: "UPLOADED" as const, totalRows: 1, acceptedRows: 0, rejectedRows: 0, duplicateRows: 0, possibleDuplicateRows: 0, sourceHeaders: ["Receipt", "Amount"], worksheetName: null, createdAt: "2026-11-28T00:00:00.000Z", completedAt: null };

beforeEach(() => {
  mocks.usePaymentAccounts.mockReturnValue({ data: [{ id: "account-1", label: "Main Paybill", type: "PAYBILL", isActive: true }], isPending: false });
  mocks.useImportBatches.mockReturnValue({ data: [], isPending: false, isError: false, isFetching: false, refetch: vi.fn() });
  mocks.useUploadStatement.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ batch, previewRows: [{ rowNumber: 2, values: ["QX123", "1500"], status: "PENDING" }] }), isPending: false });
  mocks.useImportDetails.mockReturnValue({ data: undefined, isPending: false, isError: false });
  mocks.useCancelImport.mockReturnValue({ mutateAsync: vi.fn(), isPending: false });
  mocks.useValidateImport.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ batch, previewRows: [] }), isPending: false });
  mocks.useConfirmImport.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ batch: { ...batch, status: "COMPLETED" } }), isPending: false });
  mocks.useResolvePotentialDuplicate.mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({ batch }), isPending: false });
});

describe("ImportsPage", () => {
  it("uploads a selected statement for the active client payment account", async () => {
    const user = userEvent.setup();
    render(<ImportsPage />);
    expect(screen.getByRole("link", { name: "Download a synthetic sample M-Pesa CSV" })).toHaveAttribute("href", "/sample-mpesa-statement.csv");
    const file = new File(["Receipt,Amount\nQX123,1500\n"], "statement.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("Statement File"), file);
    await user.click(screen.getByRole("button", { name: "Upload & Preview" }));
    await waitFor(() => expect(mocks.useUploadStatement.mock.results[0]?.value.mutateAsync).toHaveBeenCalledWith({ file, paymentAccountId: "account-1" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/uploaded/i);
  });

  it("uploads multiple selected statements as separate review batches", async () => {
    const user = userEvent.setup();
    const mutateAsync = vi.fn().mockResolvedValue({ batch, previewRows: [] });
    mocks.useUploadStatement.mockReturnValue({ mutateAsync, isPending: false });
    render(<ImportsPage />);
    const first = new File(["Receipt,Amount\nQX101,1500\n"], "nairobi.csv", { type: "text/csv" });
    const second = new File(["Receipt,Amount\nQX202,2500\n"], "mombasa.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("Statement File"), [first, second]);
    expect(screen.getByText("2 file(s) selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Upload & Preview" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(2));
    expect(mutateAsync).toHaveBeenNthCalledWith(1, { file: first, paymentAccountId: "account-1" });
    expect(mutateAsync).toHaveBeenNthCalledWith(2, { file: second, paymentAccountId: "account-1" });
    expect(await screen.findByRole("status")).toHaveTextContent("2 of 2 statement file(s) uploaded");
  });

  it("requires an explicit confirmation before creating imported transactions", async () => {
    const user = userEvent.setup();
    const readyBatch = { ...batch, status: "READY_FOR_CONFIRMATION" as const, acceptedRows: 1, columnMapping: { receiptCode: 0, paidIn: 1 } };
    const confirmMutation = vi.fn().mockResolvedValue({ batch: { ...readyBatch, status: "COMPLETED" } });
    mocks.useImportBatches.mockReturnValue({ data: [readyBatch], isPending: false, isError: false, isFetching: false, refetch: vi.fn() });
    mocks.useImportDetails.mockReturnValue({ data: { batch: readyBatch, previewRows: [] }, isPending: false, isError: false });
    mocks.useConfirmImport.mockReturnValue({ mutateAsync: confirmMutation, isPending: false });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ImportsPage />);
    await user.click(screen.getByRole("button", { name: "Preview" }));
    await user.click(screen.getByRole("button", { name: "Confirm & Import 1 transaction" }));
    expect(confirmSpy).toHaveBeenCalled();
    await waitFor(() => expect(confirmMutation).toHaveBeenCalledWith("batch-1"));
    confirmSpy.mockRestore();
  });

  it("requires a human decision for a possible duplicate before import confirmation", async () => {
    const user = userEvent.setup();
    const readyBatch = { ...batch, status: "READY_FOR_CONFIRMATION" as const, acceptedRows: 0, possibleDuplicateRows: 1, columnMapping: { paidIn: 1, payerPhone: 2, transactionAt: 3 } };
    const resolveMutation = vi.fn().mockResolvedValue({ batch: { ...readyBatch, possibleDuplicateRows: 0, acceptedRows: 1 } });
    mocks.useImportBatches.mockReturnValue({ data: [readyBatch], isPending: false, isError: false, isFetching: false, refetch: vi.fn() });
    mocks.useImportDetails.mockReturnValue({ data: { batch: readyBatch, previewRows: [{ id: "row-1", rowNumber: 2, values: ["", "1500", "254712345678", "2026-11-28T11:00:00Z"], status: "POSSIBLE_DUPLICATE", errors: [{ code: "POSSIBLE_DUPLICATE", message: "Review this row.", candidateTransactions: [{ transactionId: "tx-1", receiptCode: "QX123", transactionAt: "2026-11-28T11:00:00.000Z", amountMinor: "150000", payerPhone: "254712345678", direction: "CREDIT" }] }] }] }, isPending: false, isError: false });
    mocks.useResolvePotentialDuplicate.mockReturnValue({ mutateAsync: resolveMutation, isPending: false });
    render(<ImportsPage />);
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByText("POSSIBLE_DUPLICATE")).toBeInTheDocument();
    expect(screen.getByText(/Existing: QX123/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resolve 1 possible duplicate first" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Import anyway" }));
    await waitFor(() => expect(resolveMutation).toHaveBeenCalledWith({ batchId: "batch-1", rowId: "row-1", decision: "IMPORT" }));
  });

  it("shows a retryable error when payment accounts cannot be loaded", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mocks.usePaymentAccounts.mockReturnValue({ data: undefined, isPending: false, isError: true, error: new Error("Payment account request failed"), isFetching: false, refetch });
    render(<ImportsPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("Payment account request failed");
    const retry = screen.getByRole("button", { name: "Retry" });
    await user.click(retry);
    expect(refetch).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Upload & Preview" })).toBeDisabled();
  });

  it("requires a statement file before starting an upload", async () => {
    const user = userEvent.setup();
    render(<ImportsPage />);
    await user.click(screen.getByRole("button", { name: "Upload & Preview" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose one or more CSV or XLSX statement files.");
    expect(mocks.useUploadStatement.mock.results[0]?.value.mutateAsync).not.toHaveBeenCalled();
  });
});
