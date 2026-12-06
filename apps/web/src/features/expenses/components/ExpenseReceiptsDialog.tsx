import * as React from "react";
import { Download, FileText, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { downloadApiFile } from "@/lib/download";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ExpenseRecord } from "../hooks/use-expenses";
import { useDeleteExpenseReceipt, useUploadExpenseReceipt } from "../hooks/use-expenses";
import { formatBytes } from "../format";

interface Props {
  businessId: string;
  expense: ExpenseRecord | null;
  canManage: boolean;
  onClose: () => void;
}

export function ExpenseReceiptsDialog({ businessId, expense, canManage, onClose }: Props) {
  const upload = useUploadExpenseReceipt(businessId);
  const remove = useDeleteExpenseReceipt(businessId);
  const [error, setError] = React.useState<string | null>(null);
  const [downloading, setDownloading] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const uploadFile = async (file: File | undefined) => {
    if (!expense || !file) return;
    setError(null);
    try {
      await upload.mutateAsync({ expenseId: expense.id, file });
      if (fileInput.current) fileInput.current.value = "";
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to upload the receipt.");
    }
  };

  const download = async (attachmentId: string, fileName: string) => {
    if (!expense) return;
    setError(null);
    setDownloading(attachmentId);
    try {
      await downloadApiFile(
        `/businesses/${businessId}/expenses/${expense.id}/attachments/${attachmentId}`,
        fileName
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to download the receipt.");
    } finally {
      setDownloading(null);
    }
  };

  const removeFile = async (attachmentId: string) => {
    if (!expense) return;
    if (!window.confirm("Remove this receipt? The stored file will be deleted.")) return;
    setError(null);
    try {
      await remove.mutateAsync({ expenseId: expense.id, attachmentId });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to remove the receipt.");
    }
  };

  return (
    <Dialog open={Boolean(expense)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Receipts</DialogTitle>
          <DialogDescription>
            {expense ? `${expense.description} · ${expense.expenseDate}` : ""} Private PDF or image attachments.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {expense?.attachments.length ? (
            <ul className="divide-y rounded-md border">
              {expense.attachments.map((attachment) => (
                <li key={attachment.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{attachment.fileName}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(attachment.sizeBytes)} · {attachment.contentType}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void download(attachment.id, attachment.fileName)}
                      disabled={downloading === attachment.id}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloading === attachment.id ? "Downloading..." : "Download"}
                    </Button>
                    {canManage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => void removeFile(attachment.id)}
                        disabled={remove.isPending}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No receipts attached yet.</p>
          )}
          {canManage && (
            <div className="space-y-2">
              <Label htmlFor="expense-receipt-file">Attach a receipt</Label>
              <Input
                id="expense-receipt-file"
                ref={fileInput}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                onChange={(event) => void uploadFile(event.target.files?.[0])}
                disabled={upload.isPending}
              />
              <p className="text-xs text-muted-foreground">
                PDF, JPEG, PNG or WebP. Maximum 10 MB. {upload.isPending ? "Uploading..." : ""}
              </p>
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>
              <X className="h-4 w-4" />
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
