import { Check, Layers3, Sparkles, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/common/PageHeader";

const plans = [
  {
    name: "Starter",
    eyebrow: "For getting organised",
    price: "0",
    period: "forever",
    description: "A simple home for an independent accountant starting with a few clients.",
    icon: Layers3,
    tone: "slate",
    capacity: ["1 practice", "Up to 3 client businesses", "1 user", "M-Pesa imports and reconciliation", "Core reports and CSV exports"],
    note: "A practical way to start using Ujumu.",
  },
  {
    name: "Professional",
    eyebrow: "For a growing client book",
    price: "1,500",
    period: "per month",
    description: "More room to serve clients and bring a small team into your workflow.",
    icon: Sparkles,
    tone: "blue",
    capacity: ["1 practice", "Up to 15 client businesses", "Up to 3 team members", "Everything in Starter", "Team roles and client-level access", "Full reconciliation history"],
    note: "The recommended starting point for working accountants.",
    featured: true,
  },
  {
    name: "Firm",
    eyebrow: "For established practices",
    price: "4,500",
    period: "per month",
    description: "A larger operating space for firms with multiple staff and practices.",
    icon: Users,
    tone: "purple",
    capacity: ["Multiple practices", "Up to 50 client businesses", "Up to 10 team members", "Everything in Professional", "Practice-level roles and access", "Priority support (planned)"],
    note: "Designed for firms managing a broader client portfolio.",
  },
] as const;

const toneClasses = {
  slate: {
    shell: "pricing-card pricing-card--starter",
    edge: "from-slate-500/35 via-slate-400/10 to-transparent",
    top: "bg-slate-400 dark:bg-slate-500",
    icon: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
    label: "text-slate-600 dark:text-slate-300",
    check: "text-slate-500 dark:text-slate-300",
    button: "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
  },
  blue: {
    shell: "pricing-card pricing-card--professional",
    edge: "from-blue-500/45 via-blue-400/15 to-transparent",
    top: "bg-blue-500 dark:bg-blue-400",
    icon: "bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-200",
    label: "text-blue-700 dark:text-blue-300",
    check: "text-blue-600 dark:text-blue-300",
    button: "border-blue-300 bg-white text-blue-700 dark:border-blue-700 dark:bg-slate-900 dark:text-blue-200",
  },
  purple: {
    shell: "pricing-card pricing-card--firm",
    edge: "from-purple-500/40 via-purple-400/15 to-transparent",
    top: "bg-purple-500 dark:bg-purple-400",
    icon: "bg-purple-100 text-purple-700 dark:bg-purple-900/60 dark:text-purple-200",
    label: "text-purple-700 dark:text-purple-300",
    check: "text-purple-600 dark:text-purple-300",
    button: "border-purple-300 bg-white text-purple-700 dark:border-purple-800 dark:bg-slate-900 dark:text-purple-200",
  },
};

const coreFeatures = [
  ["Multi-client workspace", "Keep each client business, its Till or Paybill accounts, customers and financial records in a separate workspace context."],
  ["M-Pesa statement imports", "Import CSV and XLSX statements, map statement columns, preview rows and confirm imports after review."],
  ["Import safeguards and history", "Review import batches, retain source transaction details and flag possible duplicate payments before confirmation."],
  ["Customer and invoice records", "Maintain customer records, create invoices, import invoice spreadsheets and track paid, partially paid and outstanding balances."],
  ["Transaction ledger", "Review imported payments, inspect transaction details and follow payment records through reconciliation."],
  ["Automated reconciliation", "Generate payment-to-invoice suggestions using receipt codes, account references and combined matching evidence."],
  ["Human-reviewed allocations", "Accept or reject suggested matches, manually allocate payments and handle partial allocations."],
  ["Reversals and corrections", "Identify payment reversals, link them to original payments and reverse incorrect allocations with a recorded reason."],
  ["Exception management", "Review unmatched and ambiguous payments, assign cases, resolve them with notes or dismiss them with an explanation."],
  ["Reconciliation history", "Return to previous reconciliation runs and inspect saved run details and results."],
  ["Reports and exports", "Review reconciliation totals, outstanding balances and unallocated payments, then export supported report data."],
  ["Insights and analytics", "Explore collection performance, matching progress, outstanding invoices and exception trends."],
  ["Team access", "Invite workspace members, assign roles and control which client businesses team members can access."],
] as const;

export function PricingPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans that grow with your practice"
        description="Choose the level of client capacity and team access that fits the way you work."
        badge={<Badge variant="neutral">Plan preview</Badge>}
      />

      <div className="grid items-stretch gap-4 lg:grid-cols-3">
        {plans.map((plan) => {
          const Icon = plan.icon;
          const tone = toneClasses[plan.tone];
          return (
            <Card key={plan.name} className={`relative flex h-full flex-col overflow-hidden ${tone.shell} ${"featured" in plan && plan.featured ? "lg:shadow-[0_16px_38px_rgba(37,99,235,0.20)]" : ""}`}>
              <div className={`absolute inset-x-0 top-0 h-1.5 ${tone.top}`} />
              <div className={`pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${tone.edge}`} />
              {"featured" in plan && plan.featured ? (
                <div className="absolute right-4 top-4">
                  <Badge className="border-blue-300 bg-blue-100 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200">Most popular</Badge>
                </div>
              ) : null}
              <CardHeader className="space-y-4 pb-4">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone.icon}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${tone.label}`}>{plan.eyebrow}</p>
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  <CardDescription className="min-h-[38px] leading-relaxed">{plan.description}</CardDescription>
                </div>
                <div className="flex items-baseline gap-1.5 pt-1">
                  <span className="text-sm font-semibold text-muted-foreground">KES</span>
                  <span className="font-financial text-[34px] font-semibold leading-none tracking-tight text-foreground">{plan.price}</span>
                  <span className="text-xs text-muted-foreground">/{plan.period}</span>
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-5">
                <div className={`h-px bg-gradient-to-r ${tone.edge}`} />
                <div className="space-y-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">What's included</p>
                  <ul className="space-y-3">
                    {plan.capacity.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-[13px] leading-snug text-foreground/85">
                        <Check className={`mt-0.5 h-4 w-4 shrink-0 ${tone.check}`} aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="pricing-card-note mt-auto rounded-lg border p-3 text-xs leading-relaxed text-muted-foreground">
                  {plan.note}
                </div>
                <div className={`rounded-lg border px-3 py-2.5 text-center text-xs font-semibold ${tone.button}`}>
                  {plan.name === "Starter" ? "Free plan" : "Planned plan"}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Included in Ujumu</h2>
          <p className="mt-1 text-sm text-muted-foreground">The tools that make up the Ujumu reconciliation workflow.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {coreFeatures.map(([title, description]) => (
            <div key={title} className="rounded-xl border border-border/75 bg-card p-4">
              <h3 className="text-sm font-semibold">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="rounded-xl border border-border/80 bg-card/70 px-4 py-3.5 text-xs leading-relaxed text-muted-foreground">
        <span className="font-semibold text-foreground">Pricing preview, not yet active.</span> These are proposed KES monthly prices and plan limits for discussion. Ujumu does not currently collect subscriptions or enforce these limits. No plan change or payment can be made from this page yet.
      </div>
    </div>
  );
}
