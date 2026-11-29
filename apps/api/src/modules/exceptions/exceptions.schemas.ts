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
