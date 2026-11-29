import { NavLink } from "react-router-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useBusinessContext } from "@/hooks/use-business-context";
import { MAIN_NAVIGATION, type NavItem } from "./navigation";

interface SidebarProps {
  openMobile: boolean;
  onCloseMobile: () => void;
}

const groupLabels: Record<NavItem["group"], string> = {
  overview: "Workspace",
  ledger: "Records & Imports",
  workflow: "Reconciliation",
  system: "Administration",
};

const groupsOrder: NavItem["group"][] = ["overview", "ledger", "workflow", "system"];

export function Sidebar({ openMobile, onCloseMobile }: SidebarProps) {
  const { selectedBusiness } = useBusinessContext();

  return (
    <>
      {openMobile ? (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      ) : null}

      <aside
        aria-label="Primary Navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-[8px_0_32px_rgba(16,42,34,0.08)] transition-transform duration-200 lg:static lg:translate-x-0",
          openMobile ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="relative flex h-[76px] items-center justify-between border-b border-sidebar-border px-5">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#00A859] via-[#00A859]/50 to-transparent" aria-hidden="true" />
          <NavLink
            to="/dashboard"
            className="flex items-center gap-2.5 focus:outline-none"
            onClick={onCloseMobile}
          >
            <img src="/ujumu-mark.svg" alt="" aria-hidden="true" className="h-8 w-8 shrink-0 object-contain" />
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-white">
                Ujumu
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#78D9A2]">
                M-Pesa Ledger
              </span>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-sidebar-muted hover:bg-sidebar-accent hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {groupsOrder.map((group) => {
            const items = MAIN_NAVIGATION.filter((item) => item.group === group);
            return (
              <div key={group} className="space-y-1">
                <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-sidebar-muted/80">
                  {groupLabels[group]}
                </p>
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.to}>
                        <NavLink to={item.to} onClick={onCloseMobile}>
                          {({ isActive }) => (
                            <span className={cn(
                              "group relative flex items-center gap-3 rounded-lg px-3 py-[10px] text-[13px] font-medium transition-all duration-150",
                              isActive
                                ? "bg-[#00A859]/16 text-white shadow-[inset_0_0_0_1px_rgba(0,168,89,0.28)] before:absolute before:bottom-2 before:left-0 before:top-2 before:w-[3px] before:rounded-r-full before:bg-[#00A859]"
                                : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-white"
                            )}>
                              <Icon className={cn("h-[17px] w-[17px] shrink-0 transition-colors", isActive ? "text-[#78D9A2]" : "text-sidebar-muted group-hover:text-[#78D9A2]")} aria-hidden="true" />
                              <span>{item.label}</span>
                            </span>
                          )}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-4">
          <div className="rounded-xl border border-sidebar-border bg-sidebar-accent/80 p-3.5">
            <div className="mb-2 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#00A859] shadow-[0_0_0_3px_rgba(0,168,89,0.14)]" />
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78D9A2]">
                Active client business
              </p>
            </div>
            <p className="truncate text-[13px] font-semibold text-white">
              {selectedBusiness.name}
            </p>
            <p className="mt-0.5 text-[11px] text-sidebar-muted">
              {selectedBusiness.accessRole?.replaceAll("_", " ") ?? "No business selected"}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
