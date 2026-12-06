import { z } from "zod";

const uuid = z.string().uuid();
const positiveMinor = z.string().regex(/^[1-9]\d{0,17}$/, "Amount must be a positive integer number of minor units.");

export const businessTransactionParams = z.object({ businessId: uuid, transactionId: uuid });
export const businessAllocationParams = z.object({ businessId: uuid, allocationId: uuid });
export const businessProposalParams = z.object({ businessId: uuid, runId: uuid, proposalId: uuid });
export const acceptProposalBody = z.object({ amountMinor: positiveMinor.optional() });
export const rejectProposalBody = z.object({ reason: z.string().trim().min(3).max(500) });
export const manualAllocationBody = z.object({ invoiceId: uuid, amountMinor: positiveMinor });
export const linkTransactionReversalBody = z.object({ originalTransactionId: uuid });
export const reverseAllocationBody = z.object({
  amountMinor: positiveMinor,
  reason: z.string().trim().min(3).max(500),
});
export const idempotencyKeyHeader = z.string().min(8).max(100).regex(/^[\x21-\x7E]+$/);

export const bulkAcceptProposalsBody = z.object({
  proposalIds: z.array(uuid).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, "Proposal IDs must be unique."),
}).strict();
export const bulkRunParams = z.object({ businessId: uuid, runId: uuid });
