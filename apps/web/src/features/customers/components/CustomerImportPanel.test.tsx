import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerImportPanel } from "./CustomerImportPanel";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), invalidateQueries: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: mocks.apiRequest }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }) }));

const suggestedMapping = { name: 0, phone: 1, email: 2, externalReference: 3 };
const validRow = { rowNumber: 2, name: "Jane Wanjiku", phone: "0722000001", email: "jane@example.test", externalReference: "C-001" };
const preview = {
  format: "CSV" as const,
  headers: ["Customer Name", "Phone", "Email", "Customer Reference"],
  worksheetName: null,
  mapping: suggestedMapping,
  suggestedMapping,
  mappingErrors: [],
  rows: [
    { rowNumber: 2, values: ["Jane Wanjiku", "0722000001", "jane@example.test", "C-001"], status: "VALID" as const, normalized: validRow, errors: [] },
    { rowNumber: 3, values: ["Existing Customer", "0711111111", "", ""], status: "DUPLICATE" as const, normalized: null, errors: [{ code: "DUPLICATE_PHONE", message: "This phone number already belongs to a customer." }] },
    { rowNumber: 4, values: ["Broken Row", "", "not-an-email", ""], status: "REJECTED" as const, normalized: null, errors: [{ code: "EMAIL_INVALID", message: "Email address is not valid." }] },
  ],
  summary: { totalRows: 3, validRows: 1, duplicateRows: 1, rejectedRows: 1 },
};

beforeEach(() => {
  mocks.invalidateQueries.mockResolvedValue(undefined);
  mocks.apiRequest.mockReset();
  mocks.apiRequest
    .mockResolvedValueOnce({ preview })
    .mockResolvedValueOnce({ result: { inserted: 1, duplicateRows: 1, rejectedRows: 1, issues: [] } });
});

describe("CustomerImportPanel", () => {
  it("uploads, previews statuses and confirms only the valid rows", async () => {
    const user = userEvent.setup();
    const onImported = vi.fn();
    const onClose = vi.fn();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<CustomerImportPanel businessId="business-1" onImported={onImported} onClose={onClose} />);

    const file = new File(["Customer Name,Phone,Email,Customer Reference\nJane Wanjiku,0722000001,jane@example.test,C-001\n"], "customers.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("Customer spreadsheet"), file);
    await user.click(screen.getByRole("button", { name: "Upload & Preview" }));

    expect(await screen.findByText(/1 valid, 1 duplicates and 1 rejected/)).toBeInTheDocument();
    expect(screen.getByText("VALID")).toBeInTheDocument();
    expect(screen.getByText("DUPLICATE")).toBeInTheDocument();
    expect(screen.getByText("REJECTED")).toBeInTheDocument();
    expect(screen.getByText("This phone number already belongs to a customer.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Import 1 Customers" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenLastCalledWith(
      "/businesses/business-1/customers/imports/confirm",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ rows: [validRow] }) })
    ));
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["customers", "business-1"] });
    expect(await screen.findByText(/1 customers imported\. 1 duplicates skipped/)).toBeInTheDocument();
    expect(screen.getByText(/directory has been refreshed/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onImported).toHaveBeenCalled();
  });

  it("shows a clear error when the selected file exceeds the upload limit", async () => {
    const user = userEvent.setup();
    render(<CustomerImportPanel businessId="business-1" onImported={vi.fn()} onClose={vi.fn()} />);
    const file = new File(["x"], "large.csv", { type: "text/csv" });
    Object.defineProperty(file, "size", { value: 11 * 1024 * 1024 });
    await user.upload(screen.getByLabelText("Customer spreadsheet"), file);
    await user.click(screen.getByRole("button", { name: "Upload & Preview" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The file exceeds the 10 MB upload limit.");
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});
