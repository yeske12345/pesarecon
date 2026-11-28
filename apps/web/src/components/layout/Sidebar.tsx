import { NavLink } from "react-router-dom";
import { ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DEMO_WORKSPACE } from "@/lib/demo-data";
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
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-200 lg:static lg:translate-x-0",
          openMobile ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-5">
          <NavLink
            to="/dashboard"
            className="flex items-center gap-2.5 focus:outline-none"
            onClick={onCloseMobile}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white shadow-xs">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-white">
                PesaRecon
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-teal-300/90">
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
                        <NavLink
                          to={item.to}
                          onClick={onCloseMobile}
                          className={({ isActive }) =>
                            cn(
                              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                              isActive
                                ? "bg-teal-600/20 text-white ring-1 ring-inset ring-teal-500/40"
                                : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white"
                            )
                          }
                        >
                          <Icon className="h-4 w-4 shrink-0 text-teal-300/90" aria-hidden="true" />
                          <span>{item.label}</span>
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
          <div className="rounded-lg bg-sidebar-accent/90 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
              Accountant Workspace
            </p>
            <p className="mt-1 truncate text-xs font-medium text-white">
              {DEMO_WORKSPACE.name}
            </p>
            <p className="mt-0.5 text-[11px] text-sidebar-muted">
              {DEMO_WORKSPACE.roleLabel}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
