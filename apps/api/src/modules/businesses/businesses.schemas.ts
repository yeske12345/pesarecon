import { BUSINESS_MEMBERSHIP_ROLES, PAYMENT_ACCOUNT_TYPES } from "@ujumu/shared";
import { z } from "zod";

export const workspaceBusinessParams = z.object({ workspaceId: z.string().uuid() });
export const businessParams = z.object({ businessId: z.string().uuid() });
export const paymentAccountParams = z.object({ businessId: z.string().uuid(), accountId: z.string().uuid() });
export const createBusinessBody = z.object({
  name: z.string().trim().min(2).max(120),
  businessType: z.string().trim().max(100).nullable().optional(),
  registrationNumber: z.string().trim().max(100).nullable().optional(),
});
export const updateBusinessBody = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  businessType: z.string().trim().max(100).nullable().optional(),
  registrationNumber: z.string().trim().max(100).nullable().optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required.");
export const createPaymentAccountBody = z.object({
  accountType: z.enum(PAYMENT_ACCOUNT_TYPES),
  accountIdentifier: z.string().trim().min(1).max(100),
  displayName: z.string().trim().max(255).nullable().optional(),
});
export const updatePaymentAccountBody = z.object({
  accountType: z.enum(PAYMENT_ACCOUNT_TYPES).optional(),
  displayName: z.string().trim().max(255).nullable().optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required.");

export const setBusinessMemberRoleBody = z.object({ userId: z.string().uuid(), role: z.enum(BUSINESS_MEMBERSHIP_ROLES) });

export const createBusinessWithPaymentAccountBody = createBusinessBody.extend({ paymentAccount: createPaymentAccountBody });
