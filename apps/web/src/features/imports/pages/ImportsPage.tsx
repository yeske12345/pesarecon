import { zodResolver } from "@hookform/resolvers/zod";
import * as React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FileSpreadsheet, UploadCloud } from "lucide-react";
import { DemoNotice } from "@/components/common/DemoNotice";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, LoadingState } from "@/components/common/StateViews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useImportBatches } from "../hooks/use-import-batches";

const importRequestSchema = z.object({
  importKind: z.enum(["MPESA_STATEMENT", "INVOICES"]),
  format: z.enum(["CSV", "XLSX"]),
  mappingPreset: z.string().trim().min(2, "Select a column mapping template."),
  notes: z.string().trim().max(160).optional(),
});

type ImportRequestInput = z.infer<typeof importRequestSchema>;

export function ImportsPage() {
  const { selectedBusiness, selectedBusinessId } = useBusinessContext();
  const { data: batches, isPending } = useImportBatches(selectedBusinessId);
  const [previewNotice, setPreviewNotice] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ImportRequestInput>({
    resolver: zodResolver(importRequestSchema),
    defaultValues: {
      importKind: "MPESA_STATEMENT",
      format: "CSV",
      mappingPreset: "Standard Safaricom M-Pesa Paybill CSV",
      notes: "",
    },
  });

  const importKind = watch("importKind");
  const format = watch("format");

  const onSubmit = (values: ImportRequestInput) => {
    setPreviewNotice(
      `Form validated for ${values.importKind} (${values.format}) using "${values.mappingPreset}". File parsing, column mapping preview, and batch persistence will be enabled once the Milestone M4 backend API is implemented.`
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Statement & Invoice Imports"
        description={`Upload CSV and XLSX statements or invoice schedules for ${selectedBusiness.name}`}
        badge={<Badge variant="demo">M4 Backend Pending</Badge>}
      />

      <DemoNotice
        compact
        description="Only CSV and XLSX formats are in MVP scope. PDF/OCR extraction and live Daraja sync are excluded. Backend upload and parsing arrive in Milestone M4."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Prepare Import Batch</CardTitle>
            <CardDescription>
              Validate source type and column mapping configuration
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="import-kind">Record Type</Label>
                <Select
                  value={importKind}
                  onValueChange={(value) =>
                    setValue("importKind", value as ImportRequestInput["importKind"])
                  }
                >
                  <SelectTrigger id="import-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MPESA_STATEMENT">M-Pesa Statement</SelectItem>
                    <SelectItem value="INVOICES">Expected Invoices</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-format">Supported Format</Label>
                <Select
                  value={format}
                  onValueChange={(value) =>
                    setValue("format", value as ImportRequestInput["format"])
                  }
                >
                  <SelectTrigger id="import-format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CSV">CSV (.csv)</SelectItem>
                    <SelectItem value="XLSX">Excel Workbook (.xlsx)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mapping-preset">Column Mapping Template</Label>
                <Input id="mapping-preset" {...register("mappingPreset")} />
                {errors.mappingPreset ? (
                  <p className="text-xs text-destructive">{errors.mappingPreset.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="batch-notes">Batch Reference Note (Optional)</Label>
                <Input
                  id="batch-notes"
                  placeholder="e.g. Week 4 Paybill export"
                  {...register("notes")}
                />
              </div>

              <Button type="submit" className="w-full">
                <UploadCloud className="h-4 w-4" />
                Validate Import Setup
              </Button>

              {previewNotice ? (
                <p
                  role="status"
                  className="rounded-md border border-teal-200 bg-teal-50 p-3 text-xs leading-relaxed text-teal-900"
                >
                  {previewNotice}
                </p>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="border-b border-border/70 pb-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
              <div>
                <CardTitle>Recent Import Batches (Demonstration)</CardTitle>
                <CardDescription>
                  Preserved source batch summaries with rejected and duplicate counts
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {isPending ? (
              <div className="p-6">
                <LoadingState label="Loading import batches..." />
              </div>
            ) : !batches || batches.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No demonstration import batches"
                  description="No sample import batches exist for this client business yet."
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>File & Timestamp</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Accepted</TableHead>
                    <TableHead className="text-right">Duplicates</TableHead>
                    <TableHead className="text-right">Rejected</TableHead>
                    <TableHead>State</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((batch) => (
                    <TableRow key={batch.id}>
                      <TableCell>
                        <div className="font-financial text-xs font-medium text-foreground">
                          {batch.filename}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {batch.createdAt}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="neutral">
                          {batch.kind === "MPESA_STATEMENT" ? "Statement" : "Invoices"} ·{" "}
                          {batch.format}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-financial text-xs font-semibold text-emerald-700">
                        {batch.importedRows}
                      </TableCell>
                      <TableCell className="text-right font-financial text-xs text-amber-700">
                        {batch.duplicateRows}
                      </TableCell>
                      <TableCell className="text-right font-financial text-xs text-rose-700">
                        {batch.rejectedRows}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            batch.status === "COMPLETED" ? "success" : "warning"
                          }
                        >
                          {batch.status === "COMPLETED" ? "Completed" : "Needs Review"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
