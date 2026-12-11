import * as React from "react";
import { Palette } from "lucide-react";
import { UjumuPanel, UjumuPanelHeader, UjumuPill } from "@/components/design/ujumu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBusinessContext } from "@/hooks/use-business-context";
import { useReportBranding, useUpdateReportBranding } from "../hooks/use-report-branding";

function isAccessibleAccent(hex: string): boolean {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return false;
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // (1.05 / (lum + 0.05)) >= 4.5  <=>  lum <= 0.183; use 0.179 conservatively.
  return luminance <= 0.179;
}

/** Report Studio identity panel. Branding is workspace-level and text/colour only. */
export function ReportBrandingPanel() {
  const { selectedWorkspaceId, selectedWorkspace } = useBusinessContext();
  const query = useReportBranding(selectedWorkspaceId);
  const update = useUpdateReportBranding(selectedWorkspaceId);
  const [practiceName, setPracticeName] = React.useState("");
  const [accentColor, setAccentColor] = React.useState("#123D4A");
  const [footerNote, setFooterNote] = React.useState("");
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    if (query.data?.branding) {
      setPracticeName(query.data.branding.practiceName);
      setAccentColor(query.data.branding.accentColor);
      setFooterNote(query.data.branding.footerNote ?? "");
      setSaved(false);
    }
  }, [query.data?.branding]);

  const canManage = selectedWorkspace?.role === "OWNER" || selectedWorkspace?.role === "ADMIN";
  const validColor = isAccessibleAccent(accentColor);
  const validName = practiceName.trim().length >= 1 && practiceName.trim().length <= 120;

  const save = () => {
    setSaved(false);
    update.mutate(
      { practiceName: practiceName.trim(), accentColor: accentColor.toUpperCase(), footerNote: footerNote.trim() || null },
      { onSuccess: () => setSaved(true) }
    );
  };

  return (
    <UjumuPanel>
      <UjumuPanelHeader
        icon={<Palette />}
        eyebrow="Report Studio"
        title="Practice identity"
        description={<>Applied to the header and footer of every PDF report in this practice. Branding belongs to the practice, never to a single client, and does not fetch remote images: logos are not supported in this release, so identity is text and colour only.{query.data?.branding?.isDefault ? " Showing the practice name with the default accent until you save your own." : null}</>}
        action={<UjumuPill tone={query.data?.branding?.isDefault ? "neutral" : "success"}>{query.data?.branding?.isDefault ? "Default accent" : "Custom identity"}</UjumuPill>}
      />
      <div className="grid gap-6 p-5 pt-4 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="grid gap-1.5 text-xs font-medium">Practice name on reports
            <Input value={practiceName} maxLength={120} disabled={!canManage || query.isPending} onChange={(e) => { setPracticeName(e.target.value); setSaved(false); }} placeholder={selectedWorkspace?.name ?? "Practice name"} />
          </label>
          <label className="grid gap-1.5 text-xs font-medium">Accent colour
            <span className="flex items-center gap-2">
              <input type="color" aria-label="Choose accent colour" value={/^#[0-9A-Fa-f]{6}$/.test(accentColor) ? accentColor : "#123D4A"} disabled={!canManage} onChange={(e) => { setAccentColor(e.target.value.toUpperCase()); setSaved(false); }} className="h-9 w-12 cursor-pointer rounded border border-input bg-background" />
              <Input value={accentColor} maxLength={7} disabled={!canManage} onChange={(e) => { setAccentColor(e.target.value.toUpperCase()); setSaved(false); }} aria-label="Accent colour hex" className="max-w-32 uppercase" />
            </span>
          </label>
          {!validColor ? <p role="alert" className="text-sm text-destructive">Choose a darker accent so white header text stays readable (for example #123D4A).</p> : null}
          <label className="grid gap-1.5 text-xs font-medium">Footer note (optional)
            <Input value={footerNote} maxLength={200} disabled={!canManage} onChange={(e) => { setFooterNote(e.target.value); setSaved(false); }} placeholder="Confidential — prepared for the client" />
          </label>
          {!canManage ? <p className="text-xs text-muted-foreground">Only the practice owner or an admin can change report branding.</p> : null}
          <div className="flex items-center gap-3">
            <Button onClick={save} disabled={!canManage || !validColor || !validName || update.isPending || query.isPending}>{update.isPending ? "Saving..." : "Save branding"}</Button>
            {saved ? <span role="status" className="text-sm text-emerald-700 dark:text-emerald-300">Branding saved. New PDF exports will use it.</span> : null}
          </div>
          {update.isError ? <p role="alert" className="text-sm text-destructive">{update.error.message}</p> : null}
          {query.isError ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p> : null}
        </div>
        <div aria-label="Report branding preview">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Live preview — PDF header and footer</p>
          <div className="overflow-hidden rounded-xl border border-border shadow-sm">
            <div className="p-4" style={{ backgroundColor: validColor ? accentColor : "#123D4A" }}>
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/80">{(practiceName.trim() || "Your practice").toUpperCase()} / Financial reporting</p>
              <p className="mt-2 text-lg font-bold text-white">Reconciliation Summary Report</p>
              <p className="text-xs text-white/85">Example client business</p>
            </div>
            <div className="space-y-1.5 bg-white p-4 text-[11px] text-slate-600 dark:bg-slate-950">
              <div className="flex justify-between border-b border-slate-100 pb-1"><span>Gross imported payment volume</span><span className="font-mono">KES 100.00</span></div>
              <div className="flex justify-between"><span>Outstanding invoice balance</span><span className="font-mono">KES 30.00</span></div>
            </div>
            <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-[9px] uppercase tracking-wide text-slate-500">{footerNote.trim() || "Confidential | Contains business financial information"}</div>
          </div>
        </div>
      </div>
    </UjumuPanel>
  );
}
