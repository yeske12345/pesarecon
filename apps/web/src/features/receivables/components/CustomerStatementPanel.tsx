import * as React from "react";
import { Download, FileText, X } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadStatement, useStatement } from "../hooks/use-receivables";

export interface CustomerRef {
  id: string;
  name: string;
}

export function CustomerStatementPanel({ businessId, customer, onClose }: {
  businessId: string;
  customer: CustomerRef | null;
  onClose: () => void;
}) {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState<"csv" | "pdf" | null>(null);
  const customerId = customer?.id ?? "";
  const query = useStatement(businessId, customerId, from, to, Boolean(customer));
  const invalidRange = Boolean(from && to && from > to);

  if (!customer) return null;
  const statement = query.data;

  const exportAs = async (format: "csv" | "pdf") => {
    setExportError(null);
    setExporting(format);
    try {
      await downloadStatement(businessId, customer.id, format, from, to);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "The statement could not be exported.");
    } finally {
      setExporting(null);
    }
  };

  return (
    <Card aria-label={`Statement for ${customer.name}`}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><FileText className="h-4 w-4 text-[#008F4C]" />Statement for {customer.name}</CardTitle>
            <CardDescription>Event-based account statement: non-void invoices, payments allocated to this customer's invoices (dated by the underlying transaction when available) and allocation reversals. Unmatched payments from other customers are never included.</CardDescription>
          </div>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close statement panel"><X className="h-4 w-4" /></Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="grid gap-1 text-xs font-medium">From date<Input type="date" aria-label="Statement from date" value={from} onChange={(event) => setFrom(event.target.value)} className="w-full sm:w-44" /></label>
          <label className="grid gap-1 text-xs font-medium">To date<Input type="date" aria-label="Statement to date" value={to} onChange={(event) => setTo(event.target.value)} className="w-full sm:w-44" /></label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void exportAs("csv")} disabled={invalidRange || exporting !== null}><Download className="h-4 w-4" />{exporting === "csv" ? "Exporting..." : "Download CSV"}</Button>
            <Button size="sm" variant="outline" onClick={() => void exportAs("pdf")} disabled={invalidRange || exporting !== null}><Download className="h-4 w-4" />{exporting === "pdf" ? "Exporting..." : "Download PDF"}</Button>
          </div>
        </div>
        {invalidRange ? <p role="alert" className="text-sm text-destructive">The end date must be on or after the start date.</p> : null}
        {exportError ? <p role="alert" className="text-sm text-destructive">{exportError}</p> : null}
        {query.isPending ? <p className="text-sm text-muted-foreground" role="status">Loading statement...</p>
          : query.isError ? <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : "The statement could not be loaded."}</p><Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>
            : statement ? (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  {([["Opening balance", statement.openingBalanceMinor], ["Debits in period", statement.totalDebitsMinor], ["Credits in period", statement.totalCreditsMinor], ["Closing balance", statement.closingBalanceMinor]] as const).map(([label, value], index) => (
                    <div key={label} className={`rounded-md border p-3 ${index === 3 ? "border-[#008F4C]/40 bg-[#008F4C]/5" : "border-border"}`}>
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p className="font-financial text-sm font-semibold">{formatMoneyMinorUnits(value, statement.business.currency as "KES")}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Period: {statement.range.from ?? "start"} to {statement.range.to ?? "today"} · Generated {new Date(statement.generatedAt).toLocaleString()}</p>
                {statement.entries.length === 0 ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No statement entries were recorded for this period.</p> : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Reference</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {statement.entries.map((entry) => (
                          <TableRow key={`${entry.kind}-${entry.id}`}>
                            <TableCell className="font-financial text-xs">{entry.occurredOn}</TableCell>
                            <TableCell><Badge variant={entry.kind === "INVOICE" ? "neutral" : entry.kind === "ALLOCATION" ? "success" : "warning"}>{entry.kind.replaceAll("_", " ")}</Badge></TableCell>
                            <TableCell className="font-financial text-xs">{entry.reference}</TableCell>
                            <TableCell className="max-w-[22rem] text-xs">{entry.description}</TableCell>
                            <TableCell className="text-right font-financial text-xs">{entry.debitMinor === "0" ? "-" : formatMoneyMinorUnits(entry.debitMinor, statement.business.currency as "KES")}</TableCell>
                            <TableCell className="text-right font-financial text-xs">{entry.creditMinor === "0" ? "-" : formatMoneyMinorUnits(entry.creditMinor, statement.business.currency as "KES")}</TableCell>
                            <TableCell className="text-right font-financial text-xs font-semibold">{formatMoneyMinorUnits(entry.runningBalanceMinor, statement.business.currency as "KES")}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            ) : null}
      </CardContent>
    </Card>
  );
}
