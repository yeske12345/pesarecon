import { Building2, Check, Layers3, Sparkles, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/common/PageHeader";

const plans = [
  {
    name: "Free",
    eyebrow: "Try Ujumu",
    price: "0",
    period: "forever",
    annualPrice: null,
    description: "A simple starting point for an independent accountant bringing one client onto Ujumu.",
    icon: Layers3,
    tone: "free",
    capacity: [
      "1 client business",
      "1 user",
      "3 statement imports per month",
      "M-Pesa imports and reconciliation",
      "Basic invoice and expense workflows",
      "Basic reports and CSV exports",
    ],
    note: "Explore the core workflow before taking on a larger client book.",
  },
  {
    name: "Solo",
    eyebrow: "For independent accountants",
    price: "1,250",
    period: "per month",
    annualPrice: "12,500",
    description: "For an independent accountant managing a small, growing client portfolio.",
    icon: Sparkles,
    tone: "solo",
    capacity: [
      "Up to 3 client businesses",
      "2 users",
      "Unlimited statement imports (fair use)",
      "Full M-Pesa reconciliation and exception management",
      "Invoices, expenses and customer statements",
      "Receivables ageing and payment promises",
      "PDF and CSV reports and exports",
      "Client document requests and uploads",
    ],
    note: "A practical everyday workspace for a solo accounting practice.",
  },
  {
    name: "Practice",
    eyebrow: "For growing practices",
    price: "2,750",
    period: "per month",
    annualPrice: "27,500",
    description: "Bring your team, client work and monthly-close process into one place.",
    icon: Users,
    tone: "practice",
    capacity: [
      "Up to 10 client businesses",
      "5 users",
      "Everything in Solo",
      "Practice HQ and portfolio analytics",
      "Monthly-close tasks, reviews and approvals",
      "Budgets, cash-flow calendar and recurring workflows",
      "API and webhook access (beta)",
      "Advanced practice reporting",
    ],
    note: "The recommended plan for an accountant managing several businesses.",
    featured: true,
  },
  {
    name: "Firm",
    eyebrow: "For established firms",
    price: "5,500",
    period: "per month",
    annualPrice: "55,000",
    description: "More capacity and oversight for firms coordinating a larger client portfolio.",
    icon: Building2,
    tone: "firm",
    capacity: [
      "Unlimited client businesses",
      "Up to 15 users",
      "Everything in Practice",
      "Higher usage allowance (fair use)",
      "Expanded API capacity",
      "Priority support",
      "Assisted onboarding",
    ],
    note: "Designed for firms that need room to grow without changing their workflow.",
  },
] as const;

const toneClasses = {
  free: {
    shell: "pricing-card pricing-card--free",
    edge: "from-slate-400/45 via-slate-300/15 to-transparent",
    top: "bg-slate-400 dark:bg-slate-500",
    icon: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
    label: "text-slate-600 dark:text-slate-300",
    check: "text-slate-500 dark:text-slate-300",
    button: "border-slate-300 bg-white/70 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200",
  },
  solo: {
    shell: "pricing-card pricing-card--solo",
    edge: "from-emerald-500/55 via-emerald-400/18 to-transparent",
    top: "bg-emerald-600 dark:bg-emerald-400",
    icon: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200",
    label: "text-emerald-800 dark:text-emerald-300",
    check: "text-emerald-700 dark:text-emerald-300",
    button: "border-emerald-300 bg-white/75 text-emerald-800 dark:border-emerald-800 dark:bg-slate-900/60 dark:text-emerald-200",
  },
  practice: {
    shell: "pricing-card pricing-card--practice",
    edge: "from-blue-500/40 via-blue-400/12 to-transparent",
    top: "bg-blue-600 dark:bg-blue-400",
    icon: "bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-200",
    label: "text-blue-700 dark:text-blue-300",
    check: "text-blue-600 dark:text-blue-300",
    button: "border-blue-300 bg-white/70 text-blue-800 dark:border-blue-800 dark:bg-slate-900/60 dark:text-blue-200",
  },
  firm: {
    shell: "pricing-card pricing-card--firm",
    edge: "from-violet-500/35 via-violet-400/12 to-transparent",
    top: "bg-violet-500 dark:bg-violet-400",
    icon: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-200",
    label: "text-violet-700 dark:text-violet-300",
    check: "text-violet-600 dark:text-violet-300",
    button: "border-violet-300 bg-white/70 text-violet-800 dark:border-violet-800 dark:bg-slate-900/60 dark:text-violet-200",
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
    <div className="ujumu-redesign pricing-page space-y-6">
      <PageHeader
        title="Plans that grow with your practice"
        description="Straightforward KES pricing based on the number of client businesses and people you manage."
        badge={<Badge variant="neutral">Proposed pricing</Badge>}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/70 px-4 py-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Every paid plan includes the same core reconciliation workflow. Upgrade for more client capacity, team access and practice tools.
        </p>
        <Badge variant="success">2 months free annually</Badge>
      </div>

      <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const Icon = plan.icon;
          const tone = toneClasses[plan.tone];
          return (
            <Card
              key={plan.name}
              className={`relative flex h-full flex-col overflow-hidden ${tone.shell} ${"featured" in plan && plan.featured ? "xl:-translate-y-1 xl:shadow-[0_18px_42px_rgba(0,100,55,0.14)]" : ""}`}
            >
              <div className={`absolute inset-x-0 top-0 h-1.5 ${tone.top}`} />
              <div className={`pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${tone.edge}`} />
              {"featured" in plan && plan.featured ? (
                <div className="absolute right-4 top-4">
                  <Badge className="border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200">Most popular</Badge>
                </div>
              ) : null}
              <CardHeader className="space-y-4 pb-4">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone.icon}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${tone.label}`}>{plan.eyebrow}</p>
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  <CardDescription className="min-h-[54px] leading-relaxed">{plan.description}</CardDescription>
                </div>
                <div className="flex items-baseline gap-1.5 pt-1">
                  <span className="text-sm font-semibold text-muted-foreground">KES</span>
                  <span className="font-financial text-[34px] font-semibold leading-none tracking-tight text-foreground">{plan.price}</span>
                  <span className="text-xs text-muted-foreground">/{plan.period}</span>
                </div>
                <p className="min-h-[30px] text-[11px] leading-relaxed text-muted-foreground">
                  {plan.annualPrice ? (
                    <>KES {plan.annualPrice} billed yearly <span className="font-semibold text-emerald-700 dark:text-emerald-300">· save 2 months</span></>
                  ) : (
                    "No subscription required"
                  )}
                </p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-5">
                <div className={`h-px bg-gradient-to-r ${tone.edge}`} />
                <div className="space-y-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">What's included</p>
                  <ul className="space-y-3">
                    {plan.capacity.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-[12px] leading-snug text-foreground/85">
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
                  {plan.name === "Free" ? "Free tier proposed" : "Paid tier proposed"}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="rounded-xl border border-border/80 bg-card/70 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <span className="font-semibold text-foreground">Growing beyond your included client count?</span>{" "}
        Proposed add-on: KES 150 per additional client business per month on Solo and Practice.
      </div>

      <section className="uj-pricing-features space-y-4">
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
        <span className="font-semibold text-foreground">Pricing proposal, not yet active.</span> Prices, annual billing, add-ons, trial terms and plan limits are proposals only. Ujumu does not currently collect subscription payments or enforce these limits, and no plan change can be made from this page.
      </div>
    </div>
  );
}
