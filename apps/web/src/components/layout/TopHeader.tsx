import { Building2, FlaskConical, Menu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBusinessContext } from "@/hooks/use-business-context";
import { DEMO_WORKSPACE } from "@/lib/demo-data";

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
}

export function TopHeader({ onOpenMobileMenu }: TopHeaderProps) {
  const { businesses, selectedBusinessId, selectedBusiness, setSelectedBusinessId } =
    useBusinessContext();

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 backdrop-blur-xs sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card text-foreground hover:bg-secondary lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="hidden h-8 w-8 items-center justify-center rounded-md bg-muted text-muted-foreground sm:flex">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Active Client Business
            </span>
            <Select value={selectedBusinessId} onValueChange={setSelectedBusinessId}>
              <SelectTrigger
                aria-label="Select active client business"
                className="h-7 min-w-[200px] border-0 bg-transparent px-0 py-0 text-sm font-semibold shadow-none focus:ring-0 sm:min-w-[260px]"
              >
                <SelectValue placeholder="Select client business" />
              </SelectTrigger>
              <SelectContent>
                {businesses.map((biz) => (
                  <SelectItem key={biz.id} value={biz.id}>
                    {biz.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <div className="hidden text-right md:block">
          <p className="text-xs font-medium text-foreground">{selectedBusiness.currency} Ledger</p>
          <p className="text-[11px] text-muted-foreground">{DEMO_WORKSPACE.periodLabel}</p>
        </div>

        <Badge variant="demo" className="gap-1.5 px-2.5 py-1 text-[11px] font-medium">
          <FlaskConical className="h-3 w-3" aria-hidden="true" />
          <span>Demonstration Mode</span>
        </Badge>
      </div>
    </header>
  );
}
