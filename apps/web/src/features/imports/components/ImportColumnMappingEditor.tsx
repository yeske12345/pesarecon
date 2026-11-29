import * as React from "react";
import { CheckCircle2, WandSparkles } from "lucide-react";
import type { ImportColumnMapping } from "@ujumu/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const fields: Array<{ key: keyof ImportColumnMapping; label: string }> = [
  { key: "receiptCode", label: "M-Pesa Receipt Code" },
  { key: "transactionAt", label: "Transaction Date / Time" },
  { key: "amount", label: "Single Amount Column" },
  { key: "paidIn", label: "Paid In / Credit" },
  { key: "withdrawn", label: "Withdrawn / Debit" },
  { key: "direction", label: "Direction (required with Single Amount)" },
  { key: "payerName", label: "Payer / Other Party Name" },
  { key: "payerPhone", label: "Payer Phone Number" },
  { key: "accountReference", label: "Account Reference" },
  { key: "details", label: "Transaction Details" },
];
const aliases: Record<keyof ImportColumnMapping, string[]> = {
  receiptCode: ["receiptno", "receipt", "mpesaref", "transactionreceipt", "receiptcode", "transactionid"],
  transactionAt: ["completiontime", "transactiondate", "transactiontime", "dateandtime", "datetime"],
  amount: ["amount", "transactionamount", "value"],
  paidIn: ["paidin", "amountpaidin", "credit", "deposit", "moneyin"],
  withdrawn: ["withdrawn", "amountwithdrawn", "paidout", "debit", "withdrawal", "moneyout"],
  direction: ["direction", "creditdebit", "transactiondirection"],
  payerName: ["otherparty", "otherpartyinfo", "payername", "sendername", "customername", "name"],
  payerPhone: ["phonenumber", "mobilenumber", "msisdn", "phone", "otherpartyphone"],
  accountReference: ["account", "accountreference", "billreference", "reference", "accountnumber", "accountno"],
  details: ["details", "description", "transactiondetails", "narration"],
};

function suggestMapping(headers: string[]): ImportColumnMapping {
  const normalized = headers.map((header) => header.toLowerCase().replace(/[^a-z0-9]/g, ""));
  return Object.fromEntries(fields.flatMap(({ key }) => {
    const index = normalized.findIndex((header) => aliases[key].includes(header));
    return index < 0 ? [] : [[key, index]];
  })) as ImportColumnMapping;
}

interface Props {
  batchId: string;
  headers: string[];
  initialMapping: ImportColumnMapping | null;
  pending?: boolean;
  onValidate: (mapping: ImportColumnMapping) => Promise<void>;
}

export function ImportColumnMappingEditor({ batchId, headers, initialMapping, pending = false, onValidate }: Props) {
  const [mapping, setMapping] = React.useState<ImportColumnMapping>(initialMapping ?? suggestMapping(headers));
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const mappingKey = JSON.stringify(initialMapping ?? suggestMapping(headers));
  React.useEffect(() => { setMapping(JSON.parse(mappingKey) as ImportColumnMapping); setError(null); setNotice(null); }, [batchId, mappingKey]);

  const update = (field: keyof ImportColumnMapping, value: string) => {
    setMapping((current) => ({ ...current, [field]: value === "none" ? null : Number(value) }));
  };
  const validate = async () => {
    setError(null); setNotice(null);
    try { await onValidate(mapping); setNotice("Rows validated. Review accepted, duplicate and rejected counts before confirming the import."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "The selected columns could not be validated."); }
  };

  return <Card>
    <CardHeader><CardTitle>Map Statement Columns</CardTitle><CardDescription>We suggest mappings from the headings. Check them before validating rows. Amounts are stored as integer cents, not floating-point values.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">{fields.map(({ key, label }) => <div key={key} className="space-y-1.5"><Label htmlFor={`${batchId}-${key}`}>{label}</Label><Select value={mapping[key] === undefined || mapping[key] === null ? "none" : String(mapping[key])} onValueChange={(value) => update(key, value)}><SelectTrigger id={`${batchId}-${key}`}><SelectValue placeholder="Not mapped" /></SelectTrigger><SelectContent><SelectItem value="none">Not mapped</SelectItem>{headers.map((header, index) => <SelectItem key={`${index}-${header}`} value={String(index)}>{index + 1}. {header || `Column ${index + 1}`}</SelectItem>)}</SelectContent></Select></div>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Map either Amount + Direction, or Paid In / Withdrawn columns. Receipt code is strongly recommended.</p><Button onClick={() => void validate()} disabled={pending}><WandSparkles className="h-4 w-4" />{pending ? "Validating..." : "Validate Rows"}</Button></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" />{notice}</p>}
    </CardContent>
  </Card>;
}
