import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { useBusinessContext } from "@/hooks/use-business-context";
import { apiRequest } from "@/lib/api-client";
import { downloadApiFile } from "@/lib/download";

type ExportProfileId = "QUICKBOOKS_ONLINE" | "XERO" | "SAGE" | "ZOHO_BOOKS";
type ExportEntity = "EXPENSES" | "INVOICES" | "PAYMENTS";
interface ExportProfile {
  id: ExportProfileId;
  label: string;
  description: string;
  limitations: string[];
  entities: ExportEntity[];
}
interface ProfileList {
  businessName: string;
  counts: Record<ExportEntity, number>;
  profiles: ExportProfile[];
}
interface ExportPreview {
  profile: ExportProfileId;
  entity: ExportEntity;
  businessName: string;
  currency: string;
  totalRows: number;
  columns: Array<{ key: string; header: string; description: string }>;
  limitations: string[];
  sampleRows: Array<Record<string, string | null>>;
  filters: { from?: string; to?: string };
}

function filterQuery(from: string, to: string): string {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const value = params.toString();
  return value ? "?" + value : "";
}

export function ExportProfilesPanel() {
  const { selectedBusinessId, selectedBusiness, isLoading: businessLoading, isUnavailable, retryBusinessDirectory } = useBusinessContext();
  const [profile, setProfile] = React.useState<ExportProfileId>("QUICKBOOKS_ONLINE");
  const [entity, setEntity] = React.useState<ExportEntity>("EXPENSES");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const rangeInvalid = Boolean(from && to && from > to);
  const suffix = filterQuery(from, to);

  const profiles = useQuery({
    queryKey: ["export-profiles", selectedBusinessId, from, to],
    enabled: Boolean(selectedBusinessId) && !rangeInvalid,
    queryFn: () => apiRequest<ProfileList>(
      "/businesses/" + selectedBusinessId + "/export-profiles" + suffix
    ),
  });
  const preview = useQuery({
    queryKey: ["export-profile-preview", selectedBusinessId, profile, entity, from, to],
    enabled: Boolean(selectedBusinessId) && !rangeInvalid,
    queryFn: async () => {
      const response = await apiRequest<{ preview: ExportPreview }>(
        "/businesses/" + selectedBusinessId + "/export-profiles/" + profile + "/" + entity + "/preview" + suffix
      );
      return response.preview;
    },
  });
  const download = useMutation({
    mutationFn: () => downloadApiFile(
      "/businesses/" + selectedBusinessId + "/export-profiles/" + profile + "/" + entity + "/export" + suffix,
      "ujumu-" + profile.toLowerCase() + "-" + entity.toLowerCase() + ".csv"
    ),
  });

  const selectedProfile = profiles.data?.profiles.find((item) => item.id === profile);
  const selectedEntitySupported = selectedProfile?.entities.includes(entity) ?? false;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground"><FileSpreadsheet className="h-4 w-4" /></div>
          <div>
            <CardTitle>Accounting software exports</CardTitle>
            <CardDescription>Prepare business-scoped CSV files for your accounting workflow. These downloads do not connect or sync accounts.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {businessLoading ? <LoadingState label="Loading client business..." /> : isUnavailable ? (
          <ErrorState title="Client business unavailable" description="The business directory could not be retrieved." onRetry={retryBusinessDirectory} />
        ) : !selectedBusinessId ? (
          <p className="text-sm text-muted-foreground">Select a client business before preparing an export.</p>
        ) : profiles.isPending ? <LoadingState label="Loading export profiles..." /> : profiles.isError ? (
          <ErrorState description={profiles.error.message} onRetry={() => void profiles.refetch()} />
        ) : profiles.data ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">{selectedBusiness.name}</Badge>
              <Badge variant="demo">CSV reference export</Badge>
              {(["EXPENSES", "INVOICES", "PAYMENTS"] as const).map((item) => (
                <Badge key={item} variant="neutral">{item.toLowerCase()}: {profiles.data.counts[item].toLocaleString("en-KE")}</Badge>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <label className="grid gap-1.5 text-xs font-medium">Accounting profile
                <Select value={profile} onValueChange={(value) => { setProfile(value as ExportProfileId); download.reset(); }}>
                  <SelectTrigger aria-label="Accounting export profile"><SelectValue /></SelectTrigger>
                  <SelectContent>{profiles.data.profiles.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium">Records
                <Select value={entity} onValueChange={(value) => { setEntity(value as ExportEntity); download.reset(); }}>
                  <SelectTrigger aria-label="Export record type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXPENSES">Expenses</SelectItem>
                    <SelectItem value="INVOICES">Invoices</SelectItem>
                    <SelectItem value="PAYMENTS">Payment allocations</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium">From date<Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); download.reset(); }} /></label>
              <label className="grid gap-1.5 text-xs font-medium">To date<Input type="date" value={to} onChange={(event) => { setTo(event.target.value); download.reset(); }} /></label>
            </div>
            {rangeInvalid ? <p role="alert" className="text-sm text-destructive">The end date must be on or after the start date.</p> : null}
            {selectedProfile ? (
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-sm font-medium">{selectedProfile.label}</p>
                <p className="mt-1 text-xs text-muted-foreground">{selectedProfile.description}</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">{selectedProfile.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            ) : null}
            {preview.isPending ? <LoadingState label="Previewing export rows..." /> : preview.isError ? (
              <ErrorState description={preview.error.message} onRetry={() => void preview.refetch()} />
            ) : preview.data && selectedEntitySupported ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{preview.data.totalRows.toLocaleString("en-KE")} rows ready</p>
                    <p className="text-xs text-muted-foreground">Currency: {preview.data.currency} · Sample below is a preview, not a sync confirmation.</p>
                  </div>
                  <Button onClick={() => download.mutate()} disabled={download.isPending || preview.data.totalRows === 0 || rangeInvalid}>
                    <Download className="h-4 w-4" />{download.isPending ? "Preparing..." : "Download CSV"}
                  </Button>
                </div>
                {download.isError ? <p role="alert" className="text-sm text-destructive">{download.error.message}</p> : null}
                {download.isSuccess ? <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">Downloaded {download.data}. No records were marked as synced.</p> : null}
                {preview.data.sampleRows.length ? (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="min-w-full text-left text-xs">
                      <thead className="bg-muted/70"><tr>{preview.data.columns.map((column) => <th key={column.key} title={column.description} className="whitespace-nowrap px-3 py-2 font-semibold">{column.header}</th>)}</tr></thead>
                      <tbody>{preview.data.sampleRows.map((row, index) => <tr key={index} className="border-t">{preview.data.columns.map((column) => <td key={column.key} className="max-w-56 truncate whitespace-nowrap px-3 py-2">{row[column.key] ?? ""}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                ) : <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">No records match this selection and date range.</p>}
                <p className="text-[11px] text-muted-foreground">Hover a column heading for its meaning. CSV content is escaped for spreadsheet formula injection. Payment exports are allocation-grain and should not be summed as whole-transaction totals without considering their allocation fields.</p>
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
