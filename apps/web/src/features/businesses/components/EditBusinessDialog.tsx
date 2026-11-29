import * as React from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props { business: { id: string; name: string; registrationNumber: string | null }; onSave: (values: { name: string; registrationNumber: string | null }) => Promise<void>; }
export function EditBusinessDialog({ business, onSave }: Props) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState(business.name);
  const [registrationNumber, setRegistrationNumber] = React.useState(business.registrationNumber ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (name.trim().length < 2) { setError("Business name must be at least 2 characters."); return; }
    setSaving(true); setError(null);
    try { await onSave({ name: name.trim(), registrationNumber: registrationNumber.trim() || null }); setOpen(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update business."); }
    finally { setSaving(false); }
  };
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" variant="outline"><Pencil className="h-3.5 w-3.5" />Edit</Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle>Edit Client Business</DialogTitle><DialogDescription>Update this client's business details.</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5"><Label htmlFor={`edit-business-name-${business.id}`}>Business Name</Label><Input id={`edit-business-name-${business.id}`} value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} /></div>
        <div className="space-y-1.5"><Label htmlFor={`edit-business-registration-${business.id}`}>Registration Number</Label><Input id={`edit-business-registration-${business.id}`} value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} maxLength={100} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Changes"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
