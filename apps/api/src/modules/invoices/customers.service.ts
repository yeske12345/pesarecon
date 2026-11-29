export interface CustomerRecord {
  id: string; businessId: string; name: string; phone: string | null; email: string | null;
  externalReference: string | null; archivedAt: Date | null; createdAt: Date; updatedAt: Date;
}
export interface CreateCustomerInput {
  businessId: string; userId: string; name: string; phone?: string | null;
  email?: string | null; externalReference?: string | null;
}
export interface UpdateCustomerInput {
  businessId: string; customerId: string; userId: string;
  changes: { name?: string; phone?: string | null; email?: string | null; externalReference?: string | null };
}
export interface CustomersRepository {
  listForBusiness(businessId: string, userId: string, search?: string, includeArchived?: boolean): Promise<CustomerRecord[] | null>;
  createForBusiness(input: CreateCustomerInput): Promise<CustomerRecord | null>;
  updateForBusiness(input: UpdateCustomerInput): Promise<CustomerRecord | null>;
  archiveForBusiness(input: { businessId: string; customerId: string; userId: string }): Promise<CustomerRecord | null>;
  restoreForBusiness(input: { businessId: string; customerId: string; userId: string }): Promise<CustomerRecord | null>;
}
export interface CustomersService extends CustomersRepository {}
export function createCustomersService(repository: CustomersRepository): CustomersService {
  return {
    listForBusiness: (businessId, userId, search, includeArchived) => repository.listForBusiness(businessId, userId, search?.trim() || undefined, includeArchived),
    createForBusiness: (input) => repository.createForBusiness({ ...input, name: input.name.trim(), phone: input.phone?.trim() || null, email: input.email?.trim().toLowerCase() || null, externalReference: input.externalReference?.trim() || null }),
    updateForBusiness: (input) => repository.updateForBusiness({ ...input, changes: { ...input.changes, name: input.changes.name?.trim(), phone: input.changes.phone === undefined ? undefined : input.changes.phone?.trim() || null, email: input.changes.email === undefined ? undefined : input.changes.email?.trim().toLowerCase() || null, externalReference: input.changes.externalReference === undefined ? undefined : input.changes.externalReference?.trim() || null } }),
    archiveForBusiness: (input) => repository.archiveForBusiness(input),
    restoreForBusiness: (input) => repository.restoreForBusiness(input),
  };
}
