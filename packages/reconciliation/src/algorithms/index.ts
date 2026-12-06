import type { ReconciliationInvoice, ReconciliationTransaction } from "../types/index.js";
import { normalizeName, normalizePhone, normalizeReference, normalizeReferenceForEvidence, transactionDateOf } from "../rules/index.js";

export interface MatchFeatures {
  referenceSimilarity: number; phoneAgreement: boolean; nameSimilarity: number;
  amountSimilarity: number; daysFromIssue: number | null; daysFromDue: number | null;
  historicalPayerAgreement: boolean; aliasAgreement: boolean;
  referencePresent: boolean; phonePresent: boolean; namePresent: boolean; dueDatePresent: boolean; historyPresent: boolean; aliasPresent: boolean;
}
export interface FeatureOptions {
  /** Aliases are weak evidence only; disabled aliases are ignored entirely. */
  useAliases?: boolean;
  /** Compare references in the stricter alphanumeric evidence form. */
  enhanceReferences?: boolean;
}
export interface HistoricalPayerRelationship {
  payerPhone: string; customerPhone: string; businessId: string; successfulPayments: number;
}
export interface ScoredMatchCandidate {
  transaction: ReconciliationTransaction; invoice: ReconciliationInvoice; score: number;
  logLikelihoodRatio: number; confidence: "HIGH" | "MEDIUM" | "LOW"; features: MatchFeatures;
}
const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));

/** Jaro-Winkler string similarity, in [0, 1]. */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const radius = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = Array<boolean>(a.length).fill(false), bm = Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) for (let j = Math.max(0, i - radius); j < Math.min(i + radius + 1, b.length); j++) {
    if (!bm[j] && a[i] === b[j]) { am[i] = true; bm[j] = true; matches++; break; }
  }
  if (!matches) return 0;
  let k = 0, transpositions = 0;
  for (let i = 0; i < a.length; i++) if (am[i]) {
    while (!bm[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }
  const m = matches, jaro = (m / a.length + m / b.length + (m - transpositions / 2) / m) / 3;
  let prefix = 0;
  while (prefix < Math.min(4, a.length, b.length) && a[prefix] === b[prefix]) prefix++;
  return clamp(jaro + prefix * 0.1 * (1 - jaro));
}

/** Token Jaccard similarity, insensitive to word order. */
export function tokenJaccard(a: string, b: string): number {
  const x = new Set(a.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const y = new Set(b.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  if (!x.size || !y.size) return 0;
  let intersection = 0;
  for (const token of x) if (y.has(token)) intersection++;
  return intersection / (x.size + y.size - intersection);
}
const day = (s: string) => Math.floor(Date.parse(`${s}T00:00:00.000Z`) / 86_400_000);

export function extractMatchFeatures(tx: ReconciliationTransaction, invoice: ReconciliationInvoice, history: readonly HistoricalPayerRelationship[] = [], options: FeatureOptions = {}): MatchFeatures {
  const pn = normalizeName(tx.payerName) ?? "", cn = normalizeName(invoice.customerName) ?? "";
  const names = Math.max(jaroWinkler(pn, cn), tokenJaccard(pn, cn));
  const referenceNormalizer = options.enhanceReferences ? normalizeReferenceForEvidence : normalizeReference;
  const tr = [tx.receiptCode, tx.accountReference].map(referenceNormalizer).filter((v): v is string => !!v);
  const ir = [invoice.paymentReference, invoice.invoiceNumber].map(referenceNormalizer).filter((v): v is string => !!v);
  let refs = 0;
  for (const a of tr) for (const b of ir) refs = Math.max(refs, jaroWinkler(a, b), tokenJaccard(a, b));
  const aliases = options.useAliases === false
    ? []
    : (invoice.customerAliases ?? []).map(normalizeReferenceForEvidence).filter((v): v is string => !!v);
  const aliasTargets = [...tr, normalizeReferenceForEvidence(pn)].filter((v): v is string => !!v);
  const aliasAgreement = aliases.some((alias) => aliasTargets.includes(alias));
  const payerPhone = normalizePhone(tx.payerPhone), customerPhone = normalizePhone(invoice.customerPhone);
  const txDate = transactionDateOf(tx), issue = day(invoice.issueDate), due = invoice.dueDate ? day(invoice.dueDate) : null;
  const amount = tx.availableMinor, outstanding = invoice.outstandingMinor;
  const diff = amount > outstanding ? amount - outstanding : outstanding - amount;
  const amountSimilarity = amount <= 0n || outstanding <= 0n ? 0 : amount === outstanding || amount === invoice.amountDueMinor ? 1 : clamp(1 - Number(diff * 10_000n / (amount > outstanding ? amount : outstanding)) / 10_000);
  return {
    referenceSimilarity: refs, phoneAgreement: !!payerPhone && payerPhone === customerPhone,
    nameSimilarity: names, amountSimilarity,
    daysFromIssue: txDate ? day(txDate) - issue : null,
    daysFromDue: txDate && due !== null ? day(txDate) - due : null,
    historicalPayerAgreement: history.some(h => h.businessId === tx.businessId && h.successfulPayments > 0 && normalizePhone(h.payerPhone) === payerPhone && normalizePhone(h.customerPhone) === customerPhone),
    aliasAgreement,
    referencePresent: tr.length > 0 && ir.length > 0, phonePresent: payerPhone !== null && customerPhone !== null,
    namePresent: !!pn && !!cn, dueDatePresent: invoice.dueDate !== null,
    historyPresent: history.some(h => h.businessId === tx.businessId && h.successfulPayments > 0 && normalizePhone(h.payerPhone) === payerPhone && normalizePhone(h.customerPhone) === customerPhone),
    aliasPresent: aliases.length > 0,
  };
}

type EvidenceKey = "referenceSimilarity" | "phoneAgreement" | "nameSimilarity" | "amountSimilarity" | "daysFromIssue" | "daysFromDue" | "historicalPayerAgreement" | "aliasAgreement";
export interface FellegiSunterOptions {
  m?: Partial<Record<EvidenceKey, number>>;
  u?: Partial<Record<EvidenceKey, number>>;
}
/** Fellegi-Sunter log-likelihood ratio. Defaults are explicit priors, not trained probabilities. */
export function fellegiSunterScore(f: MatchFeatures, options: FellegiSunterOptions = {}): number {
  const m0 = { referenceSimilarity: .98, phoneAgreement: .97, nameSimilarity: .9, amountSimilarity: .9, daysFromIssue: .95, daysFromDue: .8, historicalPayerAgreement: .95, aliasAgreement: .88 };
  const u0 = { referenceSimilarity: .02, phoneAgreement: .03, nameSimilarity: .12, amountSimilarity: .08, daysFromIssue: .5, daysFromDue: .5, historicalPayerAgreement: .04, aliasAgreement: .06 };
  let score = 0;
  const add = (key: EvidenceKey, agreement: number) => {
    const m = clamp(options.m?.[key] ?? m0[key], .001, .999), u = clamp(options.u?.[key] ?? u0[key], .001, .999);
    score += agreement * Math.log(m / u) + (1 - agreement) * Math.log((1 - m) / (1 - u));
  };
  if (f.referencePresent) add("referenceSimilarity", f.referenceSimilarity);
  if (f.phonePresent) add("phoneAgreement", f.phoneAgreement ? 1 : 0);
  if (f.namePresent) add("nameSimilarity", f.nameSimilarity);
  add("amountSimilarity", f.amountSimilarity);
  if (f.daysFromIssue !== null) add("daysFromIssue", f.daysFromIssue >= 0 && f.daysFromIssue <= 120 ? 1 : 0);
  if (f.dueDatePresent && f.daysFromDue !== null) add("daysFromDue", f.daysFromDue >= -30 && f.daysFromDue <= 90 ? 1 : 0);
  if (f.historyPresent) add("historicalPayerAgreement", f.historicalPayerAgreement ? 1 : 0);
  if (f.aliasPresent) add("aliasAgreement", f.aliasAgreement ? 1 : 0);
  return score;
}
export function scoreMatchCandidate(tx: ReconciliationTransaction, invoice: ReconciliationInvoice, history: readonly HistoricalPayerRelationship[] = [], options: FeatureOptions = {}): ScoredMatchCandidate | null {
  if (tx.businessId !== invoice.businessId || tx.currency !== invoice.currency || !["OPEN", "PARTIALLY_PAID"].includes(invoice.status) || tx.availableMinor <= 0n || invoice.outstandingMinor <= 0n) return null;
  const features = extractMatchFeatures(tx, invoice, history, options), d = features.daysFromIssue;
  // Fuzzy references can share generated suffixes (for example, a receipt ID and an invoice reference). Require an independent name signal before treating similarity as identity.
  const strongIdentity = features.phoneAgreement || features.historicalPayerAgreement || (features.referenceSimilarity >= .78 && features.nameSimilarity >= .75);
  const fuzzyNameOnly = features.nameSimilarity >= .82 && !strongIdentity;
  const exactAmount = tx.availableMinor === invoice.outstandingMinor || tx.availableMinor === invoice.amountDueMinor;
  // A fuzzy name by itself is weak identity evidence. Require exact invoice-amount
  // agreement unless another independent identifier (phone, reference, history) supports it.
  const identity = strongIdentity || (fuzzyNameOnly && exactAmount);
  if (!identity || d === null || d < 0 || d > 365) return null;
  const logLikelihoodRatio = fellegiSunterScore(features), score = 1 / (1 + Math.exp(-logLikelihoodRatio));
  return { transaction: tx, invoice, score, logLikelihoodRatio, confidence: score >= .995 ? "HIGH" : score >= .90 ? "MEDIUM" : "LOW", features };
}

/** Hungarian maximum-weight one-to-one assignment. Does not model split payments. */
export function maximumWeightBipartiteMatching<T extends { transactionId: string; invoiceId: string; weight: number }>(edges: readonly T[]): T[] {
  if (!edges.length) return [];
  const rows = [...new Set(edges.map(e => e.transactionId))].sort(), cols = [...new Set(edges.map(e => e.invoiceId))].sort();
  const n = Math.max(rows.length, cols.length), w = Array.from({ length: n }, () => Array<number>(n).fill(0)), lookup = new Map<string, T>();
  for (const e of edges) {
    if (!Number.isFinite(e.weight) || e.weight < 0) throw new RangeError("Assignment weights must be finite and non-negative.");
    const i = rows.indexOf(e.transactionId), j = cols.indexOf(e.invoiceId);
    if (e.weight > w[i]![j]!) { w[i]![j] = e.weight; lookup.set(`${e.transactionId}\0${e.invoiceId}`, e); }
  }
  const u = Array<number>(n + 1).fill(0), v = Array<number>(n + 1).fill(0), p = Array<number>(n + 1).fill(0), way = Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0;
    const minv = Array<number>(n + 1).fill(Infinity), used = Array<boolean>(n + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]!; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) if (!used[j]) {
        const cur = -w[i0 - 1]![j - 1]! - u[i0]! - v[j]!;
        if (cur < minv[j]!) { minv[j] = cur; way[j] = j0; }
        if (minv[j]! < delta) { delta = minv[j]!; j1 = j; }
      }
      for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]!] = u[p[j]!]! + delta; v[j] = v[j]! - delta; } else minv[j] = minv[j]! - delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]!; p[j0] = p[j1]!; j0 = j1; } while (j0 !== 0);
  }
  const result: T[] = [];
  for (let j = 1; j <= n; j++) {
    const i = p[j]! - 1, row = rows[i], col = cols[j - 1];
    if (row === undefined || col === undefined || w[i]![j - 1]! <= 0) continue;
    const edge = lookup.get(`${row}\0${col}`); if (edge) result.push(edge);
  }
  return result.sort((a, b) => a.transactionId.localeCompare(b.transactionId) || a.invoiceId.localeCompare(b.invoiceId));
}

/** Bounded exact subset-sum for grouping partial payments into one invoice settlement. */
export function findExactSubsetSum<T>(items: readonly { value: bigint; item: T }[], target: bigint, maxItems = 8, maxStates = 50_000): T[] | null {
  if (target <= 0n || maxItems < 1) return null;
  const states = new Map<bigint, T[]>([[0n, []]]);
  for (const entry of items.filter(x => x.value > 0n).slice(0, 32)) {
    const additions: Array<[bigint, T[]]> = [];
    for (const [sum, selected] of states) {
      if (selected.length >= maxItems) continue;
      const next = sum + entry.value;
      if (next <= target && !states.has(next)) additions.push([next, [...selected, entry.item]]);
    }
    for (const [sum, selected] of additions) states.set(sum, selected);
    if (states.has(target)) return states.get(target)!;
    // Refuse an unbounded search rather than consuming excessive memory on noisy datasets.
    if (states.size > maxStates) return null;
  }
  return null;
}

export interface ReconciliationAnomaly {
  transactionId: string; code: "POSSIBLE_DUPLICATE" | "UNUSUAL_AMOUNT" | "PAYER_CHANGED";
  severity: "LOW" | "MEDIUM" | "HIGH"; explanation: string;
}
/** Explainable statement-level flags. They never post, reject, or alter an allocation. */
export function detectTransactionAnomalies(txs: readonly ReconciliationTransaction[]): ReconciliationAnomaly[] {
  const out: ReconciliationAnomaly[] = [], fingerprints = new Map<string, string>(), namesByPhone = new Map<string, Set<string>>();
  const amounts = txs.filter(t => t.transactionType === "PAYMENT" && t.direction === "CREDIT" && t.availableMinor > 0n).map(t => t.availableMinor).sort((a,b) => a < b ? -1 : a > b ? 1 : 0);
  const median = amounts.length ? amounts[Math.floor(amounts.length / 2)]! : null;
  for (const tx of txs) {
    const fingerprint = [tx.businessId, normalizeReference(tx.receiptCode) ?? "", tx.amountMinor.toString(), transactionDateOf(tx) ?? ""].join("|");
    if (tx.receiptCode) {
      const previous = fingerprints.get(fingerprint);
      if (previous && previous !== tx.id) out.push({ transactionId: tx.id, code: "POSSIBLE_DUPLICATE", severity: "HIGH", explanation: `Same receipt, amount and date as transaction ${previous}.` });
      else fingerprints.set(fingerprint, tx.id);
    }
    const phone = normalizePhone(tx.payerPhone), name = normalizeName(tx.payerName);
    if (phone && name) {
      const seen = namesByPhone.get(phone) ?? new Set<string>();
      if (seen.size && !seen.has(name)) out.push({ transactionId: tx.id, code: "PAYER_CHANGED", severity: "LOW", explanation: "This phone number appears with a different payer name in the supplied statement." });
      seen.add(name); namesByPhone.set(phone, seen);
    }
    if (tx.transactionType === "PAYMENT" && tx.direction === "CREDIT" && median !== null && tx.availableMinor > median * 10n) out.push({ transactionId: tx.id, code: "UNUSUAL_AMOUNT", severity: "MEDIUM", explanation: "Payment exceeds ten times the median positive incoming payment in this dataset." });
  }
  return out;
}
