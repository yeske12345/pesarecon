import * as React from "react";
import { Check, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCreateExpenseCategory,
  useExpenseCategories,
  useUpdateExpenseCategory,
} from "../hooks/use-expenses";

interface Props {
  businessId: string;
  open: boolean;
  onClose: () => void;
}

export function ExpenseCategoriesDialog({ businessId, open, onClose }: Props) {
  const categories = useExpenseCategories(businessId, true);
  const create = useCreateExpenseCategory(businessId);
  const update = useUpdateExpenseCategory(businessId);
  const [name, setName] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingName, setEditingName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    setError(null);
    try {
      await create.mutateAsync(name.trim());
      setName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to add the category.");
    }
  };

  const saveRename = async (categoryId: string) => {
    if (!editingName.trim()) return;
    setError(null);
    try {
      await update.mutateAsync({ categoryId, changes: { name: editingName.trim() } });
      setEditingId(null);
      setEditingName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to rename the category.");
    }
  };

  const toggle = async (categoryId: string, isActive: boolean) => {
    if (!isActive && !window.confirm("Deactivate this category? Historical expenses and budgets remain readable.")) return;
    setError(null);
    try {
      await update.mutateAsync({ categoryId, changes: { isActive: !isActive } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change the category.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Expense Categories</DialogTitle>
          <DialogDescription>
            Standard categories are fixed. Add custom categories for this client business; deactivated categories stay visible on historical records.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-category-name">Add a custom category</Label>
            <div className="flex gap-2">
              <Input
                id="new-category-name"
                value={name}
                maxLength={100}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Subscriptions"
              />
              <Button onClick={() => void add()} disabled={create.isPending || !name.trim()}>
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {categories.isPending ? (
            <p className="text-sm text-muted-foreground">Loading categories...</p>
          ) : categories.isError ? (
            <p role="alert" className="text-sm text-destructive">Unable to load categories.</p>
          ) : (
            <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
              {(categories.data?.categories ?? []).map((category) => (
                <li key={category.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                  <div className="min-w-0 flex-1">
                    {editingId === category.id ? (
                      <Input
                        aria-label={`Rename ${category.name}`}
                        value={editingName}
                        maxLength={100}
                        onChange={(event) => setEditingName(event.target.value)}
                        className="h-8"
                      />
                    ) : (
                      <p className={`text-sm ${category.isActive ? "text-foreground" : "text-muted-foreground line-through"}`}>
                        {category.name}
                        {category.isDefault && <span className="ml-2 text-[10px] uppercase tracking-wide text-muted-foreground">Standard</span>}
                        {!category.isActive && <span className="ml-2 text-[10px] uppercase tracking-wide text-muted-foreground">Inactive</span>}
                      </p>
                    )}
                  </div>
                  {!category.isDefault && (
                    <div className="flex gap-1">
                      {editingId === category.id ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => void saveRename(category.id)} disabled={update.isPending}>
                            <Check className="h-3.5 w-3.5" />
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setEditingId(null); setEditingName(""); }}>
                            <X className="h-3.5 w-3.5" />
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => { setEditingId(category.id); setEditingName(category.name); }}>
                            <Pencil className="h-3.5 w-3.5" />
                            Rename
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => void toggle(category.id, category.isActive)} disabled={update.isPending}>
                            {category.isActive ? <><X className="h-3.5 w-3.5" />Deactivate</> : <><RotateCcw className="h-3.5 w-3.5" />Reactivate</>}
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>Close</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
