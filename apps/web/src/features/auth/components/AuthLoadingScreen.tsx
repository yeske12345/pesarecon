import { LiquidGlassLogo } from "@/components/liquid-glass-logo";

interface AuthLoadingScreenProps {
  label: string;
}

export function AuthLoadingScreen({ label }: AuthLoadingScreenProps) {
  return (
    <main
      className="ujumu-auth-loading flex min-h-screen flex-col items-center justify-center gap-2 bg-background px-6"
      role="status"
      aria-live="polite"
    >
      <LiquidGlassLogo
        logo="/ujumu-logo.svg"
        ending="logo"
        theme="light"
        logoColor="original"
        background="#f3f7f4"
        tileColor="#e7f2eb"
        logoSize={220}
        logoScale={0.78}
        maxDpr={1.5}
        loop
        loopDelay={1.5}
        style={{ width: 256, height: 256, background: "transparent" }}
        aria-label="Ujumu"
      />
      <p className="text-sm font-medium tracking-wide text-foreground">{label}</p>
      <p className="text-xs text-muted-foreground">M-Pesa reconciliation for accountants</p>
    </main>
  );
}
