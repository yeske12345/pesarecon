import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useReconciliationSettings, useUpdateReconciliationSettings } from "../hooks/use-reconciliation-runs";

interface ToggleRowProps { label: string; detail: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void; }

function ToggleRow({ label, detail, checked, disabled, onChange }: ToggleRowProps) {
  return (
    <label className="flex items-start justify-between gap-4 rounded-xl border border-border/80 p-3">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{detail}</span>
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} aria-label={label} className="mt-1 h-4 w-4 shrink-0 accent-primary" />
    </label>
  );
}

export function ReconciliationSettingsPanel({ businessId, canManage }: { businessId: string; canManage: boolean }) {
  const query = useReconciliationSettings(businessId);
  const update = useUpdateReconciliationSettings(businessId);
  const [draft, setDraft] = React.useState<Parameters<typeof update.mutate>[0] | null>(null);
  const [savedAt, setSavedAt] = React.useState(false);

  React.useEffect(() => {
    if (query.data?.settings) {
      const { businessId: _id, isDefault: _def, updatedAt: _at, ...values } = query.data.settings;
      setDraft(values);
      setSavedAt(false);
    }
  }, [query.data?.settings]);

  if (!businessId) return null;
  if (query.isPending) return <Card><CardContent className="pt-6 text-sm text-muted-foreground">Loading matching settings...</CardContent></Card>;
  if (query.isError || !draft) return <Card><CardContent className="pt-6"><p role="alert" className="text-sm text-destructive">{query.error?.message ?? "Settings could not be loaded."}</p><Button size="sm" variant="outline" className="mt-3" onClick={() => void query.refetch()}>Retry</Button></CardContent></Card>;

  const patch = (changes: Partial<typeof draft>) => { setDraft((current) => current ? { ...current, ...changes } : current); setSavedAt(false); };
  const save = () => update.mutate(draft, { onSuccess: () => setSavedAt(true) });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Client matching settings</CardTitle>
          <Badge variant={query.data?.settings.isDefault ? "neutral" : "success"}>{query.data?.settings.isDefault ? "Using safe defaults" : "Custom settings"}</Badge>
        </div>
        <CardDescription>
          These settings apply only to this client and are saved with every reconciliation run. They can add or remove review evidence, but nothing here accepts a proposal or allocates a payment automatically.
          {query.data?.settings.updatedAt ? ` Last updated ${new Date(query.data.settings.updatedAt).toLocaleString("en-KE")}.` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ToggleRow label="Customer alias evidence" detail="Treat a customer's recorded aliases as weak supporting evidence for candidates. Aliases never become exact receipt-code matches." checked={draft.aliasEvidenceEnabled} disabled={!canManage} onChange={(value) => patch({ aliasEvidenceEnabled: value })} />
        <ToggleRow label="Enhanced reference normalisation" detail="Compare references in a stricter alphanumeric form (for example ignoring INV- prefixes and separators) for similarity evidence only. Exact matching still requires the stored reference to match exactly." checked={draft.referenceNormalisationEnabled} disabled={!canManage} onChange={(value) => patch({ referenceNormalisationEnabled: value })} />
        <ToggleRow label="Historical payer evidence" detail="Use previously approved payer-to-customer relationships from allocations to support candidates. Turning this off can only reduce suggestions." checked={draft.historicalPayerEvidenceEnabled} disabled={!canManage} onChange={(value) => patch({ historicalPayerEvidenceEnabled: value })} />
        <ToggleRow label="Grouped settlements" detail="Suggest several payments settling one invoice, or one payment settling several invoices, as review groups. Each leg still needs individual approval." checked={draft.groupedSettlementsEnabled} disabled={!canManage} onChange={(value) => patch({ groupedSettlementsEnabled: value })} />
        <ToggleRow label="Probabilistic assignment" detail="Rank remaining candidates with evidence scoring and a global one-to-one assignment. Results are suggestions for review, never postings." checked={draft.probabilisticAssignmentEnabled} disabled={!canManage} onChange={(value) => patch({ probabilisticAssignmentEnabled: value })} />
        <label className="grid gap-1.5 rounded-xl border border-border/80 p-3 text-sm font-medium">Minimum probabilistic score ({Math.round(draft.minimumProbabilisticScore * 100)}%)
          <span className="block text-xs font-normal leading-relaxed text-muted-foreground">Higher means fewer, stronger suggestions. The floor of 65% cannot be lowered, so weak identity evidence can never be admitted by configuration.</span>
          <input type="range" min={0.65} max={0.95} step={0.01} value={draft.minimumProbabilisticScore} disabled={!canManage} onChange={(event) => patch({ minimumProbabilisticScore: Number(event.target.value) })} aria-label="Minimum probabilistic score" className="accent-primary" />
          <span className="flex justify-between text-[11px] font-normal text-muted-foreground"><span>65% (minimum)</span><span>95%</span></span>
        </label>
        <Input type="hidden" value={businessId} readOnly aria-hidden="true" tabIndex={-1} />
        {!canManage ? <p className="text-xs text-muted-foreground">Only accountants for this client can change matching settings. Your role can view them.</p> : null}
        <div className="flex items-center gap-3 pt-1">
          <Button onClick={save} disabled={!canManage || update.isPending}>{update.isPending ? "Saving..." : "Save settings"}</Button>
          {savedAt ? <span role="status" className="text-sm text-emerald-700 dark:text-emerald-300">Saved. The next run will snapshot these settings.</span> : null}
        </div>
        {update.isError ? <p role="alert" className="text-sm text-destructive">{update.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}
