import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { Building2, ChevronDown, ChevronRight, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useBusinessContext } from "@/hooks/use-business-context";
import { MAIN_NAVIGATION, type NavItem } from "./navigation";

interface SidebarProps {
  openMobile: boolean;
  onCloseMobile: () => void;
}

const groupLabels: Record<NavItem["group"], string> = {
  overview: "Workspace",
  receivables: "Receivables",
  mpesa: "M-Pesa records",
  workflow: "Reconciliation",
  insights: "Insights",
  system: "Administration",
};

const groupsOrder: NavItem["group"][] = ["overview", "receivables", "mpesa", "workflow", "insights", "system"];

export function Sidebar({ openMobile, onCloseMobile }: SidebarProps) {
  const { selectedBusiness } = useBusinessContext();
  const navRef = useRef<HTMLElement>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const updateScrollCue = () => {
    const nav = navRef.current;
    setHasMoreBelow(Boolean(nav && nav.scrollHeight - nav.clientHeight - nav.scrollTop > 12));
  };

  useEffect(() => {
    updateScrollCue();
    window.addEventListener("resize", updateScrollCue);
    return () => window.removeEventListener("resize", updateScrollCue);
  }, []);

  return (
    <>
      {openMobile ? (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      ) : null}

      <aside
        aria-label="Primary Navigation"
        className={cn(
          "ujumu-sidebar fixed inset-y-0 left-0 z-50 flex h-dvh w-[268px] shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-200 lg:sticky lg:top-0 lg:translate-x-0",
          openMobile ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="ujumu-sidebar-glow" aria-hidden="true" />
        <div className="relative z-10 flex h-[82px] shrink-0 items-center justify-between border-b border-sidebar-border/80 px-5">
          <NavLink
            to="/dashboard"
            className="group flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#78D9A2] focus-visible:ring-offset-4 focus-visible:ring-offset-sidebar"
            onClick={onCloseMobile}
          >
            <span className="ujumu-brand-mark relative grid h-9 w-12 shrink-0 place-items-center rounded-lg bg-[#00A859]/10 shadow-[0_5px_18px_rgba(0,168,89,0.12)]">
              <img src="/ujumu-mark.svg" alt="" aria-hidden="true" className="h-8 w-8 object-contain transition-transform duration-200 group-hover:scale-105" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block text-[15px] font-bold tracking-[-0.035em] text-white">Ujumu</span>
              <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.2em] text-[#78D9A2]">M-Pesa Ledger</span>
            </span>
          </NavLink>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-2 text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#78D9A2] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav ref={navRef} onScroll={updateScrollCue} className="ujumu-sidebar-nav relative z-10 min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-3.5 py-5">
          {groupsOrder.map((group, groupIndex) => {
            const items = MAIN_NAVIGATION.filter((item) => item.group === group);
            return (
              <section key={group} className="space-y-2" aria-label={groupLabels[group]}>
                <div className="flex items-center gap-2 px-3">
                  <span className="h-1 w-1 rounded-full bg-[#55c98a]/80" aria-hidden="true" />
                  <p className="text-[9px] font-bold uppercase tracking-[0.19em] text-sidebar-muted/75">
                    {groupLabels[group]}
                  </p>
                  {groupIndex === 0 ? <span className="ml-auto h-px flex-1 bg-sidebar-border/70" aria-hidden="true" /> : null}
                </div>
                <ul className="space-y-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.to}>
                        <NavLink to={item.to} onClick={onCloseMobile} end={item.to === "/dashboard"}>
                          {({ isActive }) => (
                            <span className={cn(
                              "ujumu-nav-link group relative flex min-h-[42px] items-center gap-3 rounded-xl px-3 text-[12.5px] font-medium transition-all duration-150",
                              isActive
                                ? "ujumu-nav-link-active text-white"
                                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/75 hover:text-white"
                            )}>
                              <span className={cn(
                                "grid h-[27px] w-[27px] shrink-0 place-items-center rounded-lg transition-all duration-150",
                                isActive
                                  ? "bg-[#00A859]/20 text-[#8ce5b2] shadow-[inset_0_0_0_1px_rgba(120,217,162,0.13)]"
                                  : "text-sidebar-muted group-hover:bg-white/[0.045] group-hover:text-[#78D9A2]"
                              )}>
                                <Icon className="h-[16px] w-[16px]" strokeWidth={isActive ? 2.15 : 1.85} aria-hidden="true" />
                              </span>
                              <span className="flex-1 truncate">{item.label}</span>
                              {isActive ? (
                                <ChevronRight className="h-3.5 w-3.5 text-[#78D9A2]/90" aria-hidden="true" />
                              ) : null}
                            </span>
                          )}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {hasMoreBelow ? (
            <div className="ujumu-sidebar-scroll-cue sticky bottom-0 -mt-2 flex h-10 items-end justify-center pb-1" aria-hidden="true">
              <span className="flex items-center gap-1 rounded-full border border-white/10 bg-sidebar/95 px-2.5 py-1 text-[8px] font-semibold tracking-[0.16em] text-sidebar-muted shadow-lg">
                <ChevronDown className="h-3 w-3 text-[#78D9A2]" /> SCROLL FOR MORE
              </span>
            </div>
          ) : null}
        </nav>

        <div className="relative z-10 shrink-0 border-t border-sidebar-border/80 p-3.5">
          <div className="ujumu-client-panel relative overflow-hidden rounded-xl border border-[#4d8a68]/35 p-3.5">
            <div className="relative">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg border border-[#78D9A2]/15 bg-[#00A859]/15 text-[#8ce5b2]">
                    <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-[#a9d9ba]">Current workspace</span>
                </div>
                <span className="h-1.5 w-1.5 rounded-full bg-[#55d58e] shadow-[0_0_0_3px_rgba(85,213,142,0.12)]" aria-label="Workspace active" />
              </div>
              <p className="truncate text-[12px] font-semibold tracking-[-0.01em] text-white" title={selectedBusiness.name}>
                {selectedBusiness.name}
              </p>
              <p className="mt-1 truncate text-[10px] capitalize text-sidebar-muted">
                {selectedBusiness.accessRole?.replaceAll("_", " ") ?? "No business selected"}
              </p>
              <div className="mt-3 flex items-center gap-1.5 border-t border-white/[0.08] pt-2.5 text-[9px] font-medium tracking-wide text-sidebar-muted/90">
                <ShieldCheck className="h-3 w-3 text-[#78D9A2]" aria-hidden="true" />
                PRIVATE ACCOUNTING SPACE
              </div>
            </div>
          </div>
          <p className="mt-3 px-1 text-center text-[9px] font-medium tracking-[0.12em] text-sidebar-muted/45">UJUMU <span className="px-1">·</span> FINANCIAL WORKSPACE</p>
        </div>
      </aside>
    </>
  );
}
