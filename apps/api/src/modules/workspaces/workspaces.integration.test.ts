import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "./workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresAuthRepository } from "../auth/auth.repository.js";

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
  it("creates secure, email-bound invitations and assigns only selected client businesses", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 2 });
    const suffix = randomUUID();
    const ownerEmail = `invite-owner-${suffix}@example.test`;
    const adminEmail = `invite-admin-${suffix}@example.test`;
    const memberEmail = `invite-member-${suffix}@example.test`;
    const clientAdminEmail = `invite-client-admin-${suffix}@example.test`;
    const [owner] = await database.sql<{ id: string }[]>`INSERT INTO users (email,password_hash,full_name) VALUES (${ownerEmail},'test-hash','Invite Owner') RETURNING id`;
    const [admin] = await database.sql<{ id: string }[]>`INSERT INTO users (email,password_hash,full_name) VALUES (${adminEmail},'test-hash','Invite Admin') RETURNING id`;
    const [member] = await database.sql<{ id: string }[]>`INSERT INTO users (email,password_hash,full_name) VALUES (${memberEmail},'test-hash','Invite Member') RETURNING id`;
    const [clientAdmin] = await database.sql<{ id: string }[]>`INSERT INTO users (email,password_hash,full_name) VALUES (${clientAdminEmail},'test-hash','Invite Client Admin') RETURNING id`;
    if (!owner || !admin || !member || !clientAdmin) throw new Error("Failed to create invitation test users.");
    const repository = createPostgresWorkspaceRepository(database);
    let workspaceId: string | undefined;
    try {
      const workspace = await repository.createForUser({ userId: owner.id, name: `Invite Workspace ${suffix}` });
      workspaceId = workspace.id;
      const [business] = await database.sql<{ id: string }[]>`INSERT INTO businesses (workspace_id,name) VALUES (${workspace.id},'Assigned Client') RETURNING id`;
      if (!business) throw new Error("Failed to create invitation test business.");
      const adminInvite = await repository.createInvitation({ workspaceId: workspace.id, actorUserId: owner.id, email: adminEmail, workspaceRole: "ADMIN", businessRole: null, businessIds: [] });
      expect(adminInvite).not.toBeNull();
      await expect(repository.acceptInvitation(adminInvite!.token, admin.id, adminEmail)).resolves.toEqual({ workspaceId: workspace.id, workspaceName: workspace.name });
      await expect(repository.listMembers(workspace.id, admin.id)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ userId: admin.id, role: "ADMIN" })]));
      const businessRepository = createPostgresBusinessesRepository(database);
      await expect(businessRepository.findForUser(business.id, admin.id)).resolves.toMatchObject({ id: business.id, role: "WORKSPACE_OWNER" });
      await expect(repository.createInvitation({ workspaceId: workspace.id, actorUserId: admin.id, email: `another-admin-${suffix}@example.test`, workspaceRole: "ADMIN", businessRole: null, businessIds: [] })).resolves.toBeNull();
      const clientAdminInvite = await repository.createInvitation({ workspaceId: workspace.id, actorUserId: admin.id, email: clientAdminEmail, workspaceRole: "MEMBER", businessRole: "BUSINESS_ADMIN", businessIds: [business.id] });
      expect(clientAdminInvite).not.toBeNull();
      await expect(repository.acceptInvitation(clientAdminInvite!.token, clientAdmin.id, clientAdminEmail)).resolves.toEqual({ workspaceId: workspace.id, workspaceName: workspace.name });
      const [clientAdminAssignment] = await database.sql<{ role: string }[]>`SELECT role FROM business_memberships WHERE business_id = ${business.id} AND user_id = ${clientAdmin.id}`;
      expect(clientAdminAssignment?.role).toBe("BUSINESS_ADMIN");
      const created = await repository.createInvitation({ workspaceId: workspace.id, actorUserId: admin.id, email: memberEmail, workspaceRole: "MEMBER", businessRole: "ACCOUNTANT", businessIds: [business.id] });
      expect(created).not.toBeNull();
      expect(created?.token).toHaveLength(43);
      expect(created?.invitation.email).toBe(memberEmail);
      const authRepository = createPostgresAuthRepository(database);
      await expect(authRepository.hasValidWorkspaceInvitation(memberEmail, created!.token)).resolves.toBe(true);
      await expect(authRepository.hasValidWorkspaceInvitation("other@example.test", created!.token)).resolves.toBe(false);
      await expect(repository.acceptInvitation(created!.token, member.id, "other@example.test")).resolves.toBeNull();
      await expect(repository.acceptInvitation(created!.token, member.id, memberEmail)).resolves.toEqual({ workspaceId: workspace.id, workspaceName: workspace.name });
      await expect(authRepository.hasValidWorkspaceInvitation(memberEmail, created!.token)).resolves.toBe(false);
      await expect(repository.acceptInvitation(created!.token, member.id, memberEmail)).resolves.toBeNull();
      await expect(repository.listForUser(member.id)).resolves.toEqual([expect.objectContaining({ id: workspace.id, role: "MEMBER" })]);
      await expect(repository.setMemberRole(workspace.id, member.id, "ADMIN", owner.id)).resolves.toBe(true);
      await expect(repository.setMemberRole(workspace.id, admin.id, "MEMBER", member.id)).resolves.toBe(false);
      await expect(repository.removeMember(workspace.id, owner.id, admin.id)).resolves.toBe(false);
      const [assignment] = await database.sql<{ role: string }[]>`SELECT role FROM business_memberships WHERE business_id = ${business.id} AND user_id = ${member.id}`;
      expect(assignment?.role).toBe("ACCOUNTANT");
      const team = await repository.listMembers(workspace.id, owner.id);
      expect(team).toEqual(expect.arrayContaining([expect.objectContaining({ userId: member.id, businessAccess: [expect.objectContaining({ businessId: business.id, businessName: "Assigned Client", role: "ACCOUNTANT" })] }), expect.objectContaining({ userId: clientAdmin.id, businessAccess: [expect.objectContaining({ businessId: business.id, businessName: "Assigned Client", role: "BUSINESS_ADMIN" })] })]));
      const pending = await repository.listInvitations(workspace.id, owner.id);
      expect(pending).toEqual([]);
    } finally {
      if (workspaceId) {
        await database.sql`DELETE FROM businesses WHERE workspace_id = ${workspaceId}`;
        await database.sql`DELETE FROM workspaces WHERE id = ${workspaceId}`;
      }
      await database.sql`DELETE FROM users WHERE id IN (${owner.id}, ${admin.id}, ${member.id}, ${clientAdmin.id})`;
      await database.close();
    }
  });

});
