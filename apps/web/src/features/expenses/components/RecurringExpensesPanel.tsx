import * as React from "react";
import { CalendarClock, PlayCircle } from "lucide-react";
import { formatMoneyMinorUnits } from "@ujumu/shared";
import { ErrorState, LoadingState } from "@/components/common/StateViews";
import { UjumuEmpty, UjumuPanel, UjumuPill, UjumuToolbar } from "@/components/design/ujumu";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ExpenseCategory, RecurringExpenseTemplate } from "../hooks/use-expenses";
import {
  useCreateRecurringExpenseTemplate,
  useGenerateRecurringExpenseDraft,
  useRecurringExpenseTemplates,
  useUpdateRecurringExpenseTemplate,
} from "../hooks/use-expenses";
import { RecurringTemplateDialog } from "./RecurringTemplateDialog";

interface Props {
  businessId: string;
  canManage: boolean;
  categories: ExpenseCategory[];
}

const CADENCE_LABEL: Record<string, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUAL: "Annual",
};

export function RecurringExpensesPanel({ businessId, canManage, categories }: Props) {
  const query = useRecurringExpenseTemplates(businessId);
  const create = useCreateRecurringExpenseTemplate(businessId);
  const update = useUpdateRecurringExpenseTemplate(businessId);
  const generate = useGenerateRecurringExpenseDraft(businessId);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const templates = query.data?.templates ?? [];

  const generateDraft = async (template: RecurringExpenseTemplate) => {
    setError(null);
    setNotice(null);
    try {
      const result = await generate.mutateAsync({ templateId: template.id });
      setNotice(`Draft recorded for ${result.occurrenceDate}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate the next draft.");
    }
  };

  const toggle = async (template: RecurringExpenseTemplate) => {
    setError(null);
    setNotice(null);
    try {
      await update.mutateAsync({ templateId: template.id, changes: { isActive: !template.isActive } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change the recurring expense.");
    }
  };

  return (
    <div className="space-y-4">
      <UjumuToolbar className="items-center justify-between">
        <div>
          <p className="text-sm font-medium text-foreground">Recurring expense templates</p>
          <p className="text-xs text-muted-foreground">Drafts are generated only on request and start as planned expenses.</p>
        </div>
        {canManage && (
          <RecurringTemplateDialog
            categories={categories}
            onSave={(input) => create.mutateAsync(input).then(() => undefined)}
          />
        )}
      </UjumuToolbar>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-primary">{notice}</p>}

      {query.isPending ? (
        <LoadingState label="Loading recurring expenses..." />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : templates.length === 0 ? (
        <UjumuEmpty
          icon={<CalendarClock className="h-5 w-5" />}
          title="No recurring expenses"
          description="Add rent, subscriptions or other repeating bills, then generate each draft when it is due."
        />
      ) : (
        <UjumuPanel flush>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
            <div>
              <p className="uj-eyebrow">Recurring bills</p>
              <h2 className="text-sm font-semibold tracking-tight text-foreground">Templates and next occurrences</h2>
            </div>
            <UjumuPill tone="info">{templates.length} template{templates.length === 1 ? "" : "s"}</UjumuPill>
          </div>
          <div className="uj-table-wrap">
            <Table scrollable={false} className="uj-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Cadence</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Next Occurrence</TableHead>
                  <TableHead>End</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((template) => (
                  <TableRow key={template.id} className={template.isActive ? undefined : "opacity-60"}>
                    <TableCell>
                      <p className="font-medium text-foreground">{template.description}</p>
                      <p className="text-xs text-muted-foreground">{template.supplier ?? "No supplier"}</p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{template.categoryName}</TableCell>
                    <TableCell className="text-xs">{CADENCE_LABEL[template.cadence] ?? template.cadence}</TableCell>
                    <TableCell className="uj-amount text-xs font-semibold">{formatMoneyMinorUnits(template.amountMinor, template.currency as "KES")}</TableCell>
                    <TableCell className="uj-nowrap font-financial text-xs">{template.nextOccurrenceDate}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{template.endDate ?? "-"}</TableCell>
                    <TableCell><UjumuPill tone={template.isActive ? "success" : "neutral"}>{template.isActive ? "Active" : "Paused"}</UjumuPill></TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1">
                        {canManage && (
                          <>
                            <Button size="sm" variant="outline" onClick={() => void generateDraft(template)} disabled={generate.isPending || !template.isActive}>
                              <PlayCircle className="h-3.5 w-3.5" />
                              Generate next draft
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => void toggle(template)} disabled={update.isPending}>
                              {template.isActive ? "Pause" : "Resume"}
                            </Button>
                            <RecurringTemplateDialog
                              categories={categories}
                              template={template}
                              onSave={(input, isActive) =>
                                update.mutateAsync({
                                  templateId: template.id,
                                  changes: { ...input, ...(isActive === undefined ? {} : { isActive }) },
                                }).then(() => undefined)
                              }
                            />
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </UjumuPanel>
      )}
    </div>
  );
}
