import { useQuery } from "@tanstack/react-query";

export interface DemoReconciliationRun {
  id: string;
  businessId: string;
  runLabel: string;
  executedAt: string;
  confirmedMatches: number;
  suggestedCandidates: number;
  unresolvedCount: number;
}

const DEMO_RUNS: DemoReconciliationRun[] = [
  {
    id: "run-demo-01",
    businessId: "biz-savannah",
    runLabel: "Nov 2026 Week 4 Run (Synthetic)",
    executedAt: "2026-11-28 09:50 EAT",
    confirmedMatches: 31,
    suggestedCandidates: 4,
    unresolvedCount: 5,
  },
  {
    id: "run-demo-02",
    businessId: "biz-kileleshwa",
    runLabel: "Nov 2026 Store Till Run (Synthetic)",
    executedAt: "2026-11-27 14:00 EAT",
    confirmedMatches: 21,
    suggestedCandidates: 2,
    unresolvedCount: 3,
  },
];

export function useReconciliationRuns(businessId: string) {
  return useQuery({
    queryKey: ["reconciliation-runs", businessId],
    queryFn: async () => DEMO_RUNS.filter((run) => run.businessId === businessId),
    enabled: Boolean(businessId),
  });
}
