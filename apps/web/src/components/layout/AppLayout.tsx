import * as React from "react";
import { useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopHeader } from "./TopHeader";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [openMobile, setOpenMobile] = React.useState(false);
  const { pathname } = useLocation();

  React.useEffect(() => {
    setOpenMobile(false);
    const main = document.getElementById("main-content");
    if (main) main.scrollTop = 0;
  }, [pathname]);

  return (
    <div className="uj-app-shell flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <Sidebar openMobile={openMobile} onCloseMobile={() => setOpenMobile(false)} />

      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TopHeader onOpenMobileMenu={() => setOpenMobile(true)} />
        <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6 sm:py-7 xl:px-9 xl:py-8">
          <div className="mx-auto max-w-[1480px] space-y-7">{children}</div>
        </main>
      </div>
    </div>
  );
}
