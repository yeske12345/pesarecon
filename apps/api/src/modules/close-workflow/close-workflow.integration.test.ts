import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresCloseWorkflowRepository } from "./close-workflow.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("monthly close workflow PostgreSQL integration", () => {
  it("snapshots templates idempotently, enforces review separation and locks dated financial writes until reasoned reopen", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 6 });
    const suffix = randomUUID();
    let ownerId: string | undefined;
    let reviewerId: string | undefined;
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    let templateId: string | undefined;
    const period = "2026-12";
    const periodInvoiceDate = "2026-12-05";
    const nextPeriodInvoiceDate = "2027-01-05";
    const repository = createPostgresCloseWorkflowRepository(database);

    try {
      const users = await database.sql.unsafe<Array<{id:string}>>(
        "INSERT INTO users (email,password_hash,full_name) VALUES ($1,'hash','Close Owner') RETURNING id",
        ["close-owner-" + suffix + "@example.test"],
      );
      ownerId = users[0]!.id;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({
        userId: ownerId, name: "Close Practice " + suffix,
      });
      workspaceId = workspace.id;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({
        userId: ownerId, workspaceId, name: "Close Client " + suffix,
      });
      businessId = business!.id;

      const reviewers = await database.sql.unsafe<Array<{id:string}>>(
        "INSERT INTO users (email,password_hash,full_name) VALUES ($1,'hash','Independent Reviewer') RETURNING id",
        ["close-reviewer-" + suffix + "@example.test"],
      );
      reviewerId = reviewers[0]!.id;
      await database.sql.unsafe(
        "INSERT INTO workspace_memberships (workspace_id,user_id,role) VALUES ($1,$2,'ADMIN')",
        [workspaceId, reviewerId],
      );

      const template = await repository.createTemplate({
        workspaceId, userId: ownerId, name: "Reusable close " + suffix,
        description: "Synthetic integration template",
        tasks: [{
          title: "Review the source evidence", instructions: "Check synthetic evidence.",
          category: "REVIEW", priority: "HIGH", isRequired: true, dueDay: 31,
        }],
      }) as { id: string };
      templateId = template.id;

      const custom = await repository.listTemplatesForGeneration(templateId, ownerId);
      expect(custom?.tasks).toHaveLength(1);
      const first = await repository.generate({
        businessId, period, userId: ownerId, template: custom!, templateId,
      });
      const repeated = await repository.generate({
        businessId, period, userId: ownerId, template: custom!, templateId,
      });
      expect(first).toEqual({ inserted: 1, existing: 0 });
      expect(repeated).toEqual({ inserted: 0, existing: 1 });

      const tasks = await repository.listTasks({ businessId, period, userId: ownerId });
      expect(tasks).not.toBeNull();
      expect(tasks).toHaveLength(1);
      const task = tasks![0] as { id: string; dueDate: string };
      expect(task.dueDate).toBe("2026-12-31");
      await repository.transition({ businessId, period, userId: ownerId, action: "START", note: null });
      await repository.updateTask({ businessId, taskId: task.id, userId: ownerId, changes: { status: "COMPLETED" } });
      await repository.transition({ businessId, period, userId: ownerId, action: "SUBMIT", note: null });

      await expect(database.sql.unsafe(
        "INSERT INTO invoices (business_id,invoice_number,amount_due_minor,currency,issue_date,status) VALUES ($1,$2,10000,'KES',$3,'OPEN')",
        [businessId, "SUBMITTED-" + suffix, periodInvoiceDate],
      )).rejects.toThrow(/Accounting period 2026-12 is submitted for review or locked/);

      await repository.transition({
        businessId, period, userId: reviewerId, action: "REQUEST_CHANGES", note: "Please attach the missing review note.",
      });
      await database.sql.unsafe(
        "INSERT INTO invoices (business_id,invoice_number,amount_due_minor,currency,issue_date,status) VALUES ($1,$2,10000,'KES',$3,'OPEN')",
        [businessId, "RETURNED-" + suffix, periodInvoiceDate],
      );

      await repository.transition({ businessId, period, userId: ownerId, action: "START", note: null });
      await repository.updateTask({ businessId, taskId: task.id, userId: ownerId, changes: { notes: "Preparer addressed the review comment." } });
      await repository.transition({ businessId, period, userId: ownerId, action: "SUBMIT", note: "Resubmitted after changes" });

      await expect(repository.transition({
        businessId, period, userId: ownerId, action: "APPROVE", note: null,
      })).rejects.toBeInstanceOf(ConflictError);

      await repository.transition({
        businessId, period, userId: reviewerId, action: "APPROVE", note: "Reviewed independently",
      });
      await expect(database.sql.unsafe(
        "INSERT INTO invoices (business_id,invoice_number,amount_due_minor,currency,issue_date,status) VALUES ($1,$2,10000,'KES',$3,'OPEN')",
        [businessId, "APPROVED-" + suffix, periodInvoiceDate],
      )).rejects.toThrow(/Accounting period 2026-12 is submitted for review or locked/);

      await repository.transition({
        businessId, period, userId: ownerId, action: "LOCK", note: "December close approved",
      });

      await expect(database.sql.unsafe(
        "INSERT INTO invoices (business_id,invoice_number,amount_due_minor,currency,issue_date,status) VALUES ($1,$2,10000,'KES',$3,'OPEN')",
        [businessId, "LOCKED-" + suffix, periodInvoiceDate],
      )).rejects.toThrow(/Accounting period 2026-12 is submitted for review or locked/);

      await database.sql.unsafe(
        "INSERT INTO invoices (business_id,invoice_number,amount_due_minor,currency,issue_date,status) VALUES ($1,$2,10000,'KES',$3,'OPEN')",
        [businessId, "OPEN-" + suffix, nextPeriodInvoiceDate],
      );

      await expect(repository.updateTask({
        businessId, taskId: task.id, userId: ownerId, changes: { notes: "Cannot edit after lock" },
      })).rejects.toBeInstanceOf(ConflictError);

      await repository.transition({
        businessId, period, userId: ownerId, action: "REOPEN", note: "Client supplied corrected source evidence",
      });
      await database.sql.unsafe(
        "INSERT INTO invoices (business_id,invoice_number,amount_due_minor,currency,issue_date,status) VALUES ($1,$2,12000,'KES',$3,'OPEN')",
        [businessId, "REOPENED-" + suffix, periodInvoiceDate],
      );

      const status = await database.sql.unsafe<Array<{status:string;reopenReason:string}>>(
        "SELECT status,reopen_reason AS \"reopenReason\" FROM month_end_closes WHERE business_id=$1 AND period=$2",
        [businessId, period],
      );
      expect(status[0]).toMatchObject({ status: "IN_REVIEW", reopenReason: "Client supplied corrected source evidence" });
    } finally {
      if (businessId) {
        await database.sql.unsafe("UPDATE month_end_closes SET status='IN_REVIEW' WHERE business_id=$1 AND period=$2", [businessId, period]);
        await database.sql.unsafe("DELETE FROM invoices WHERE business_id=$1", [businessId]);
        await database.sql.unsafe("DELETE FROM close_period_tasks WHERE business_id=$1", [businessId]);
        await database.sql.unsafe("DELETE FROM month_end_closes WHERE business_id=$1", [businessId]);
        await database.sql.unsafe("DELETE FROM audit_events WHERE business_id=$1", [businessId]);
        await database.sql.unsafe("DELETE FROM businesses WHERE id=$1", [businessId]);
      }
      if (templateId) {
        await database.sql.unsafe("DELETE FROM close_template_tasks WHERE template_id=$1", [templateId]);
        await database.sql.unsafe("DELETE FROM close_templates WHERE id=$1", [templateId]);
      }
      if (workspaceId) {
        await database.sql.unsafe("DELETE FROM audit_events WHERE entity_id=$1", [workspaceId]);
        await database.sql.unsafe("DELETE FROM workspaces WHERE id=$1", [workspaceId]);
      }
      if (reviewerId) await database.sql.unsafe("DELETE FROM users WHERE id=$1", [reviewerId]);
      if (ownerId) await database.sql.unsafe("DELETE FROM users WHERE id=$1", [ownerId]);
      await database.close();
    }
  });
});
