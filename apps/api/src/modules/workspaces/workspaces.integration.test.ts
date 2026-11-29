import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "./workspaces.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("workspace PostgreSQL integration", () => {
  it("creates owner membership atomically and scopes workspace lists to the user", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");

    const database = createDatabase({ url: databaseUrl, maxConnections: 2 });
    const suffix = randomUUID();
    const email = `workspace-${suffix}@example.test`;
    const [user] = await database.sql<{ id: string }[]>`
      INSERT INTO users (email, password_hash, full_name)
      VALUES (${email}, 'test-only-hash', 'Workspace Integration')
      RETURNING id
    `;
    if (!user) throw new Error("Failed to create integration test user.");

    const repository = createPostgresWorkspaceRepository(database);
    let workspaceId: string | undefined;

    try {
      const workspace = await repository.createForUser({
        userId: user.id,
        name: `Workspace ${suffix}`,
      });
      workspaceId = workspace.id;

      expect(workspace).toMatchObject({
        name: `Workspace ${suffix}`,
        role: "OWNER",
      });
      expect(workspace.createdAt).toBeInstanceOf(Date);

      await expect(repository.listMembers(workspace.id, user.id)).resolves.toEqual([
        expect.objectContaining({ userId: user.id, email, fullName: "Workspace Integration", role: "OWNER" }),
      ]);
      const memberId = randomUUID();
      await database.sql`INSERT INTO users (id, email, password_hash, full_name) VALUES (${memberId}, ${`member-${suffix}@example.test`}, 'test-only-hash', 'Workspace Member')`;
      await database.sql`INSERT INTO workspace_memberships (workspace_id, user_id, role) VALUES (${workspace.id}, ${memberId}, 'MEMBER')`;
      await expect(repository.listMembers(workspace.id, memberId)).resolves.toBeNull();
      await database.sql`DELETE FROM users WHERE id = ${memberId}`;
      await expect(repository.listMembers(workspace.id, randomUUID())).resolves.toBeNull();

      const ownWorkspaces = await repository.listForUser(user.id);
      expect(ownWorkspaces.map((item) => item.id)).toContain(workspace.id);

      const ownWorkspace = await repository.findForUserById(workspace.id, user.id);
      expect(ownWorkspace).toMatchObject({ id: workspace.id, role: "OWNER" });
      expect(await repository.findForUserById(workspace.id, randomUUID())).toBeNull();

      const otherUserWorkspaces = await repository.listForUser(randomUUID());
      expect(otherUserWorkspaces).toEqual([]);

      const orphanName = `Must Roll Back ${suffix}`;
      await expect(
        repository.createForUser({ userId: randomUUID(), name: orphanName })
      ).rejects.toBeDefined();

      const [orphan] = await database.sql<{ id: string }[]>`
        SELECT id FROM workspaces WHERE name = ${orphanName}
      `;
      expect(orphan).toBeUndefined();
    } finally {
      if (workspaceId) {
        await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      }
      await database.sql`DELETE FROM users WHERE id = ${user.id}`;
      await database.close();
    }
  });
});
