import * as React from "react";
import { Sidebar } from "./Sidebar";
import { TopHeader } from "./TopHeader";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [openMobile, setOpenMobile] = React.useState(false);

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <Sidebar openMobile={openMobile} onCloseMobile={() => setOpenMobile(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader onOpenMobileMenu={() => setOpenMobile(true)} />
        <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 sm:py-7 xl:px-9 xl:py-8">
          <div className="mx-auto max-w-[1480px] space-y-7">{children}</div>
        </main>
      </div>
    </div>
  );
}
