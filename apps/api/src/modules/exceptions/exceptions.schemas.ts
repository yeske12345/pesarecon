import { EXCEPTION_STATUSES, EXCEPTION_TYPES } from "@ujumu/shared";
import { z } from "zod";
const uuid=z.string().uuid();
export const exceptionParams=z.object({businessId:uuid,exceptionId:uuid});
export const exceptionBusinessParams=z.object({businessId:uuid});
export const exceptionQuery=z.object({
  status:z.enum(EXCEPTION_STATUSES).optional(),
  type:z.enum(EXCEPTION_TYPES).optional(),
});
export const assignExceptionBody=z.object({assignedTo:uuid});
export const resolveExceptionBody=z.object({note:z.string().trim().min(3).max(1000)});

export const bulkIdempotencyKeyHeader=z.string().trim().min(8).max(100).regex(/^[\x21-\x7E]+$/,"Idempotency key must contain printable ASCII characters.");
const bulkExceptionIds=z.array(uuid).min(1).max(50).refine((ids)=>new Set(ids).size===ids.length,"Exception IDs must be unique.");
export const bulkExceptionBody=z.discriminatedUnion("action",[
  z.object({action:z.literal("ASSIGN"),exceptionIds:bulkExceptionIds,assignedTo:uuid}).strict(),
  z.object({action:z.literal("RESOLVE"),exceptionIds:bulkExceptionIds,note:z.string().trim().min(3).max(1000)}).strict(),
  z.object({action:z.literal("DISMISS"),exceptionIds:bulkExceptionIds,note:z.string().trim().min(3).max(1000)}).strict(),
]);

export const exceptionEvidenceFileParams=z.object({businessId:uuid,exceptionId:uuid,fileId:uuid});
export const voidExceptionEvidenceBody=z.object({reason:z.string().trim().min(3).max(1000)});
