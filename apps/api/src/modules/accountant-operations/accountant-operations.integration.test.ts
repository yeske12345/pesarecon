import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresAccountantOperationsRepository } from "./accountant-operations.repository.js";

const databaseUrl = process.env.DATABASE_URL;
const describeWithDatabase = databaseUrl ? describe : describe.skip;

describeWithDatabase("accountant operations PostgreSQL timezone integration", () => {
  it("uses the client timezone for M-Pesa evidence dates and month-end activity counts", async () => {
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const database = createDatabase({ url: databaseUrl, maxConnections: 4 });
    const suffix = randomUUID();
    let userId: string | undefined;
    let workspaceId: string | undefined;
    let businessId: string | undefined;
    try {
      const [user] = await database.sql`INSERT INTO users (email,password_hash,full_name) VALUES (${`accountant-tz-${suffix}@example.test`},'hash','Timezone Accountant') RETURNING id`;
      const actorId = user!.id;
      userId = actorId;
      const workspace = await createPostgresWorkspaceRepository(database).createForUser({ userId: actorId, name: `Timezone Practice ${suffix}` });
      const workspaceKey = workspace.id;
      workspaceId = workspaceKey;
      const business = await createPostgresBusinessesRepository(database).createForWorkspace({ userId: actorId, workspaceId: workspaceKey, name: `Timezone Client ${suffix}` });
      const clientId = business!.id;
      businessId = clientId;
      await database.sql`UPDATE businesses SET timezone='America/Los_Angeles' WHERE id=${clientId}`;
      const account = await createPostgresBusinessesRepository(database).createPaymentAccount({ businessId: clientId, userId: actorId, accountType: "PAYBILL", accountIdentifier: `TZ-${suffix}` });
      const [batch] = await database.sql`
        INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows)
        VALUES (${clientId},${account!.id},${actorId},'MPESA_TRANSACTIONS','timezone.csv',${`${suffix}.csv`},${suffix.replaceAll('-','').padEnd(64,'a').slice(0,64)},100,'[]'::jsonb,'COMPLETED',1,1)
        RETURNING id
      `;
      const [row] = await database.sql`
        INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data)
        VALUES (${clientId},${batch!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id
      `;
      const [transaction] = await database.sql`
        INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,transaction_at,source_fingerprint)
        VALUES (${clientId},${account!.id},${row!.id},${`TZ-${suffix}`},'PAYMENT','CREDIT',2500,'KES','2026-12-01T00:30:00Z',${`${suffix}-transaction`})
        RETURNING id
      `;

      const repository = createPostgresAccountantOperationsRepository(database);
      const evidence = await repository.getEvidence(clientId, "2026-11", actorId);
      expect(evidence?.mpesaReceipts).toContainEqual(expect.objectContaining({ id: transaction!.id, transactionDate: "2026-11-30", amountMinor: "2500" }));
      const closes = await repository.listWorkspaceCloses(workspaceKey, "2026-11", actorId);
      expect(closes).toHaveLength(1);
      expect(closes?.[0]?.counts.mpesaTransactions).toBe(1);
    } finally {
      if (businessId) {
        await database.sql`DELETE FROM transactions WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM import_rows WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM import_batches WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM payment_accounts WHERE business_id=${businessId}`;
        await database.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if (workspaceId) await database.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      if (userId) await database.sql`DELETE FROM users WHERE id=${userId}`;
      await database.close();
    }
  });
});
