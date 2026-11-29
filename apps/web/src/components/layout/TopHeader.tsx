import { Building2, LogOut, Menu } from "lucide-react";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useBusinessContext } from "@/hooks/use-business-context";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
}

export function TopHeader({ onOpenMobileMenu }: TopHeaderProps) {
  const {
    businesses,
    selectedBusinessId,
    selectedBusiness,
    setSelectedBusinessId,
    isLoading: isLoadingBusinesses,
    isUnavailable: businessesUnavailable,
  } = useBusinessContext();
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-[76px] shrink-0 items-center justify-between gap-4 border-b border-border/80 bg-white/95 px-4 shadow-[0_2px_12px_rgba(23,40,32,0.035)] backdrop-blur-md sm:px-6 xl:px-8">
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
            <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#008F4C]">
              Active Client Business
            </span>
            <Select
              value={selectedBusinessId}
              onValueChange={setSelectedBusinessId}
              disabled={isLoadingBusinesses || businessesUnavailable || businesses.length === 0}
            >
              <SelectTrigger
                aria-label="Select active client business"
                className="h-8 min-w-[200px] rounded-md border border-transparent bg-transparent px-2 py-0 text-[14px] font-semibold shadow-none hover:border-border hover:bg-muted/60 focus:ring-0 sm:min-w-[260px]"
              >
                <SelectValue
                  placeholder={
                    isLoadingBusinesses
                      ? "Loading client businesses..."
                      : businessesUnavailable
                        ? "Businesses unavailable"
                        : businesses.length === 0
                          ? "No client businesses yet"
                          : "Select client business"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {businesses.map((biz) => (
                  <SelectItem key={biz.id} value={biz.id}>
                    {biz.name}
                  </SelectItem>
                ))}
                {businesses.length === 0 && (
                  <SelectItem value="__no-businesses" disabled>
                    {isLoadingBusinesses
                      ? "Loading client businesses..."
                      : businessesUnavailable
                        ? "Could not load businesses. Refresh to retry."
                        : "Create a client business to get started."}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <div className="hidden text-right md:block">
          <p className="text-xs font-semibold text-foreground">{selectedBusiness.currency} Ledger</p>
          <p className="flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-[#00A859]" />{selectedBusiness.id === "none" ? "No business selected" : "Workspace active"}</p>
        </div>

        <span className="hidden text-xs text-muted-foreground xl:inline">{user?.fullName}</span>
        <Button type="button" size="sm" variant="ghost" aria-label="Sign out" onClick={() => void handleSignOut()} disabled={isSigningOut}>
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign out</span>
        </Button>
        <Badge variant="neutral" className="px-2.5 py-1 text-[11px] font-medium">
          Private beta
        </Badge>
      </div>
    </header>
  );
}
