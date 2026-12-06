import { z } from "zod";
import { EXPORT_ENTITIES, EXPORT_PROFILE_IDS } from "./export-profiles.domain.js";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const exportBusinessParams = z.object({ businessId: uuid });

export const exportProfileParams = z.object({
  businessId: uuid,
  profile: z.enum(EXPORT_PROFILE_IDS),
  entity: z.enum(EXPORT_ENTITIES),
});

export const exportFiltersQuery = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: "The start date must not be after the end date.",
    path: ["from"],
  });
