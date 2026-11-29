import type { BusinessMembershipRole, PaymentAccountType } from "@ujumu/shared";

export type BusinessAccessRole = BusinessMembershipRole | "WORKSPACE_OWNER";
export interface BusinessRecord {
  id: string; workspaceId: string; name: string; businessType: string | null;
  registrationNumber: string | null; currency: string; timezone: string; isActive: boolean;
  role: BusinessAccessRole; createdAt: Date; updatedAt: Date;
}
export interface PaymentAccountRecord {
  id: string; businessId: string; accountType: PaymentAccountType; accountIdentifier: string;
  displayName: string | null; isActive: boolean; createdAt: Date; updatedAt: Date;
}
export interface CreateBusinessInput { userId: string; workspaceId: string; name: string; businessType?: string | null; registrationNumber?: string | null; }
export interface UpdateBusinessInput { name?: string; businessType?: string | null; registrationNumber?: string | null; timezone?: string; }
export interface CreatePaymentAccountInput { userId: string; businessId: string; accountType: PaymentAccountType; accountIdentifier: string; displayName?: string | null; }
export interface CreateBusinessWithPaymentAccountInput extends CreateBusinessInput { paymentAccount: Omit<CreatePaymentAccountInput, "userId" | "businessId">; }
export interface BusinessSetupRecord { business: BusinessRecord; paymentAccount: PaymentAccountRecord; }
export interface UpdatePaymentAccountInput { userId: string; businessId: string; accountId: string; changes: { accountType?: PaymentAccountType; displayName?: string | null; isActive?: boolean }; }
export interface SetBusinessMemberRoleInput { businessId: string; actorUserId: string; memberUserId: string; role: BusinessMembershipRole; }
export interface BusinessMemberRecord { userId: string; email: string; fullName: string; role: BusinessMembershipRole; }
export interface BusinessWorkspaceMemberRecord { userId: string; email: string; fullName: string; role: "OWNER" | "ADMIN" | "MEMBER"; }
export interface BusinessesRepository {
  createForWorkspace(input: CreateBusinessInput): Promise<BusinessRecord | null>;
  createForWorkspaceWithPaymentAccount(input: CreateBusinessWithPaymentAccountInput): Promise<BusinessSetupRecord | null>;
  listForWorkspace(workspaceId: string, userId: string): Promise<BusinessRecord[]>;
  findForUser(businessId: string, userId: string): Promise<BusinessRecord | null>;
  updateForUser(businessId: string, userId: string, changes: UpdateBusinessInput): Promise<BusinessRecord | null>;
  archiveForUser(businessId: string, userId: string): Promise<BusinessRecord | null>;
  restoreForUser(businessId: string, userId: string): Promise<BusinessRecord | null>;
  deleteEmptyForUser(businessId: string, userId: string): Promise<boolean>;
  listPaymentAccounts(businessId: string, userId: string): Promise<PaymentAccountRecord[] | null>;
  createPaymentAccount(input: CreatePaymentAccountInput): Promise<PaymentAccountRecord | null>;
  updatePaymentAccount(input: UpdatePaymentAccountInput): Promise<PaymentAccountRecord | null>;
  setMemberRole(input: SetBusinessMemberRoleInput): Promise<boolean>;
  removeMember(input: { businessId: string; actorUserId: string; memberUserId: string }): Promise<boolean>;
  listMembers(businessId: string, actorUserId: string): Promise<BusinessMemberRecord[] | null>;
  listWorkspaceMembersForBusiness(businessId: string, actorUserId: string): Promise<BusinessWorkspaceMemberRecord[] | null>;
}
export interface BusinessesService extends BusinessesRepository {}
export function createBusinessesService(repository: BusinessesRepository): BusinessesService {
  return {
    createForWorkspace: (input) => repository.createForWorkspace({ ...input, name: input.name.trim() }),
    createForWorkspaceWithPaymentAccount: (input) => repository.createForWorkspaceWithPaymentAccount({ ...input, name: input.name.trim(), paymentAccount: { ...input.paymentAccount, accountIdentifier: input.paymentAccount.accountIdentifier.trim() } }),
    listForWorkspace: (workspaceId, userId) => repository.listForWorkspace(workspaceId, userId),
    findForUser: (businessId, userId) => repository.findForUser(businessId, userId),
    updateForUser: (businessId, userId, changes) => repository.updateForUser(businessId, userId, changes),
    archiveForUser: (businessId, userId) => repository.archiveForUser(businessId, userId),
    restoreForUser: (businessId, userId) => repository.restoreForUser(businessId, userId),
    deleteEmptyForUser: (businessId, userId) => repository.deleteEmptyForUser(businessId, userId),
    listPaymentAccounts: (businessId, userId) => repository.listPaymentAccounts(businessId, userId),
    createPaymentAccount: (input) => repository.createPaymentAccount({ ...input, accountIdentifier: input.accountIdentifier.trim() }),
    updatePaymentAccount: (input) => repository.updatePaymentAccount(input),
    setMemberRole: (input) => repository.setMemberRole(input),
    removeMember: (input) => repository.removeMember(input),
    listMembers: (businessId, actorUserId) => repository.listMembers(businessId, actorUserId),
    listWorkspaceMembersForBusiness: (businessId, actorUserId) => repository.listWorkspaceMembersForBusiness(businessId, actorUserId),
  };
}
