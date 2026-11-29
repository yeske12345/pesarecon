import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "./businesses.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("business and payment-account PostgreSQL integration", () => {
  it("isolates businesses and payment accounts by workspace and membership", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 3 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    const workspaceIds: string[] = [];
    const businessIds: string[] = [];
    try {
      for (const label of ["owner", "outsider", "workspace-member"]) {
        const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`${label}-${suffix}@example.test`}, 'test-hash', 'Business Integration') RETURNING id`;
        if (!user) throw new Error("Could not create integration user");
        userIds.push(user.id);
      }
      const workspaceRepository = createPostgresWorkspaceRepository(database);
      const ownerWorkspace = await workspaceRepository.createForUser({ userId: userIds[0]!, name: `Owner ${suffix}` });
      const outsiderWorkspace = await workspaceRepository.createForUser({ userId: userIds[1]!, name: `Outsider ${suffix}` });
      workspaceIds.push(ownerWorkspace.id, outsiderWorkspace.id);
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${ownerWorkspace.id}, ${userIds[2]!}, 'MEMBER')`;

      const repository = createPostgresBusinessesRepository(database);
      const memberCreatedBusiness = await repository.createForWorkspace({ userId: userIds[2]!, workspaceId: ownerWorkspace.id, name: `Member Forbidden ${suffix}` });
      if (memberCreatedBusiness) businessIds.push(memberCreatedBusiness.id);
      expect(memberCreatedBusiness).toBeNull();
      const business = await repository.createForWorkspace({ userId: userIds[0]!, workspaceId: ownerWorkspace.id, name: `Client ${suffix}` });
      if (!business) throw new Error("Business was not created");
      businessIds.push(business.id);
      const atomicSetup = await repository.createForWorkspaceWithPaymentAccount({
        userId: userIds[0]!, workspaceId: ownerWorkspace.id, name: `Atomic Client ${suffix}`,
        paymentAccount: { accountType: "PAYBILL", accountIdentifier: `ATOMIC-${suffix}`, displayName: "Primary Paybill" },
      });
      expect(atomicSetup).toMatchObject({
        business: { name: `Atomic Client ${suffix}`, role: "BUSINESS_ADMIN" },
        paymentAccount: { accountType: "PAYBILL", accountIdentifier: `ATOMIC-${suffix}` },
      });
      businessIds.push(atomicSetup!.business.id);

      const rolledBackName = `Rollback Client ${suffix}`;
      await expect(repository.createForWorkspaceWithPaymentAccount({
        userId: userIds[0]!, workspaceId: ownerWorkspace.id, name: rolledBackName,
        paymentAccount: { accountType: "PAYBILL", accountIdentifier: "X".repeat(101) },
      })).rejects.toBeDefined();
      const [rolledBackBusiness] = await database.sql<{ id: string }[]>`SELECT id FROM businesses WHERE workspace_id = ${ownerWorkspace.id} AND name = ${rolledBackName}`;
      expect(rolledBackBusiness).toBeUndefined();

      expect(business.role).toBe("BUSINESS_ADMIN");
      expect(await repository.findForUser(business.id, userIds[0]!)).toMatchObject({ id: business.id, role: "WORKSPACE_OWNER" });
      expect(await repository.findForUser(business.id, userIds[1]!)).toBeNull();
      expect(await repository.findForUser(business.id, userIds[2]!)).toBeNull();
      expect(await repository.listForWorkspace(ownerWorkspace.id, userIds[1]!)).toEqual([]);

      const secondBusiness = await repository.createForWorkspace({ userId: userIds[0]!, workspaceId: ownerWorkspace.id, name: `Second Client ${suffix}` });
      if (!secondBusiness) throw new Error("Second business was not created");
      businessIds.push(secondBusiness.id);
      expect(await repository.listForWorkspace(ownerWorkspace.id, userIds[0]!)).toHaveLength(3);
      await expect(repository.updateForUser(secondBusiness.id, userIds[0]!, { name: "Updated Client" })).resolves.toMatchObject({ name: "Updated Client", isActive: true });
      await expect(repository.archiveForUser(secondBusiness.id, userIds[0]!)).resolves.toMatchObject({ name: "Updated Client", isActive: false });
      await expect(repository.archiveForUser(secondBusiness.id, userIds[0]!)).resolves.toBeNull();
      await expect(repository.restoreForUser(secondBusiness.id, userIds[0]!)).resolves.toMatchObject({ name: "Updated Client", isActive: true });
      await expect(repository.deleteEmptyForUser(secondBusiness.id, userIds[0]!)).rejects.toThrow("Business not found");
      await expect(repository.archiveForUser(secondBusiness.id, userIds[0]!)).resolves.toMatchObject({ isActive: false });
      await expect(repository.deleteEmptyForUser(secondBusiness.id, userIds[0]!)).resolves.toBe(true);
      expect(await repository.findForUser(secondBusiness.id, userIds[0]!)).toBeNull();

      await expect(repository.setMemberRole({ businessId: business.id, actorUserId: userIds[0]!, memberUserId: userIds[2]!, role: "VIEWER" })).resolves.toBe(true);
      expect(await repository.findForUser(business.id, userIds[2]!)).toMatchObject({ role: "VIEWER" });
      await expect(repository.listMembers(business.id, userIds[0]!)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ userId: userIds[0]!, role: "BUSINESS_ADMIN" }), expect.objectContaining({ userId: userIds[2]!, role: "VIEWER" })]));
      await expect(repository.listMembers(business.id, userIds[1]!)).resolves.toBeNull();
      await expect(repository.removeMember({ businessId: business.id, actorUserId: userIds[0]!, memberUserId: userIds[2]! })).resolves.toBe(true);
      expect(await repository.findForUser(business.id, userIds[2]!)).toBeNull();
      await expect(repository.listWorkspaceMembersForBusiness(business.id, userIds[0]!)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ userId: userIds[2]!, role: "MEMBER" })]));
      await expect(repository.listWorkspaceMembersForBusiness(business.id, userIds[0]!)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ userId: userIds[0]!, role: "OWNER" }), expect.objectContaining({ userId: userIds[2]!, role: "MEMBER" })]));
      await expect(repository.listWorkspaceMembersForBusiness(business.id, userIds[1]!)).resolves.toBeNull();
      await expect(repository.setMemberRole({ businessId: business.id, actorUserId: userIds[1]!, memberUserId: userIds[2]!, role: "ACCOUNTANT" })).resolves.toBe(false);
      await expect(repository.setMemberRole({ businessId: business.id, actorUserId: userIds[0]!, memberUserId: userIds[1]!, role: "ACCOUNTANT" })).resolves.toBe(false);
      expect(await repository.updateForUser(business.id, userIds[2]!, { name: "Unauthorized Rename" })).toBeNull();
      expect(await repository.createPaymentAccount({ userId: userIds[2]!, businessId: business.id, accountType: "TILL", accountIdentifier: `VIEWER-${suffix}` })).toBeNull();

      const account = await repository.createPaymentAccount({ userId: userIds[0]!, businessId: business.id, accountType: "PAYBILL", accountIdentifier: `PB-${suffix}` });
      expect(account).toMatchObject({ businessId: business.id, accountType: "PAYBILL" });
      expect(await repository.listPaymentAccounts(business.id, userIds[0]!)).toHaveLength(1);
      expect(await repository.listPaymentAccounts(business.id, userIds[2]!)).toBeNull();
      expect(await repository.updatePaymentAccount({ userId: userIds[2]!, businessId: business.id, accountId: account!.id, changes: { isActive: false } })).toBeNull();
      expect(await repository.updatePaymentAccount({ userId: userIds[0]!, businessId: business.id, accountId: account!.id, changes: { isActive: false } })).toMatchObject({ isActive: false });

      await expect(repository.createForWorkspace({ userId: userIds[1]!, workspaceId: ownerWorkspace.id, name: `Intrusion ${suffix}` })).resolves.toBeNull();
    } finally {
      for (const id of businessIds) {
        await database.sql`DELETE FROM payment_accounts WHERE business_id = ${id}`;
        await database.sql`DELETE FROM businesses WHERE id = ${id}`;
      }
      for (const id of workspaceIds) await database.sql`DELETE FROM workspaces WHERE id = ${id}`;
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await database.close();
    }
  });
});
