import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresCustomersRepository } from "./customers.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("customers PostgreSQL integration", () => {
  it("enforces business scope and viewer read-only access", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 3 });
    const suffix = randomUUID();
    const userIds: string[] = [];
    let workspaceId: string | undefined;
    const businessIds: string[] = [];
    try {
      for (const role of ["owner", "viewer", "outsider"]) {
        const [user] = await database.sql<{ id: string }[]>`INSERT INTO users (email, password_hash, full_name) VALUES (${`${role}-${suffix}@example.test`}, 'test-hash', 'Customer Integration') RETURNING id`;
        userIds.push(user!.id);
      }
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: userIds[0]!, name: `Customer Workspace ${suffix}` });
      workspaceId = workspace.id;
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${userIds[1]!}, 'MEMBER')`;
      const businesses = createPostgresBusinessesRepository(database);
      for (const name of ["Customer Client A", "Customer Client B"]) {
        const business = await businesses.createForWorkspace({ userId: userIds[0]!, workspaceId: workspace.id, name: `${name} ${suffix}` });
        businessIds.push(business!.id);
      }
      await database.sql`INSERT INTO business_memberships (business_id, user_id, role) VALUES (${businessIds[0]!}, ${userIds[1]!}, 'VIEWER')`;
      const repository = createPostgresCustomersRepository(database);
      const created = await repository.createForBusiness({ businessId: businessIds[0]!, userId: userIds[0]!, name: "Jane Wanjiku", phone: "0712345678", email: "jane@example.test", externalReference: "C-001" });
      expect(created).toMatchObject({ businessId: businessIds[0], name: "Jane Wanjiku", email: "jane@example.test" });
      await expect(repository.listForBusiness(businessIds[0]!, userIds[0]!)).resolves.toHaveLength(1);
      await expect(repository.listForBusiness(businessIds[0]!, userIds[1]!)).resolves.toHaveLength(1);
      await expect(repository.listForBusiness(businessIds[0]!, userIds[2]!)).resolves.toBeNull();
      await expect(repository.createForBusiness({ businessId: businessIds[0]!, userId: userIds[1]!, name: "Viewer blocked" })).resolves.toBeNull();
      await expect(repository.updateForBusiness({ businessId: businessIds[0]!, customerId: created!.id, userId: userIds[1]!, changes: { name: "Viewer blocked" } })).resolves.toBeNull();
      await expect(repository.listForBusiness(businessIds[1]!, userIds[0]!)).resolves.toEqual([]);
      await expect(repository.updateForBusiness({ businessId: businessIds[1]!, customerId: created!.id, userId: userIds[0]!, changes: { name: "Cross business" } })).resolves.toBeNull();
      await expect(repository.updateForBusiness({ businessId: businessIds[0]!, customerId: created!.id, userId: userIds[0]!, changes: { phone: null, externalReference: "C-002" } })).resolves.toMatchObject({ phone: null, externalReference: "C-002" });
      await expect(repository.archiveForBusiness({ businessId: businessIds[0]!, customerId: created!.id, userId: userIds[0]! })).resolves.toMatchObject({ archivedAt: expect.any(Date) });
      await expect(repository.listForBusiness(businessIds[0]!, userIds[0]!)).resolves.toEqual([]);
      await expect(repository.listForBusiness(businessIds[0]!, userIds[0]!, undefined, true)).resolves.toHaveLength(1);
      await expect(repository.restoreForBusiness({ businessId: businessIds[0]!, customerId: created!.id, userId: userIds[0]! })).resolves.toMatchObject({ archivedAt: null });
      await expect(repository.archiveForBusiness({ businessId: businessIds[0]!, customerId: created!.id, userId: userIds[1]! })).resolves.toBeNull();
    } finally {
      for (const id of businessIds) {
        await database.sql`DELETE FROM customers WHERE business_id = ${id}`;
        await database.sql`DELETE FROM businesses WHERE id = ${id}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      for (const id of userIds) await database.sql`DELETE FROM users WHERE id = ${id}`;
      await database.close();
    }
  });
});
