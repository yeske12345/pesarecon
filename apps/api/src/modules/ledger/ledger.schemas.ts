import { TRANSACTION_RECONCILIATION_STATUSES } from "@ujumu/shared";
import { z } from "zod";
const uuid = z.string().uuid();
export const ledgerBusinessParams = z.object({ businessId: uuid });
export const ledgerTransactionQuery = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(TRANSACTION_RECONCILIATION_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
