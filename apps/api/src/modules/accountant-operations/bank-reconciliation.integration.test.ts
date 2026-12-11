import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDatabase } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresBankReconciliationRepository } from "./bank-reconciliation.repository.js";

const databaseUrl=process.env.DATABASE_URL;
const describeDb=databaseUrl?describe:describe.skip;

describeDb("bank reconciliation PostgreSQL integration",()=>{
  it("confirms exact one-to-one evidence links, preserves unlink history, blocks duplicates and respects period locks",async()=>{
    if(!databaseUrl)throw new Error("DATABASE_URL is required");
    const db=createDatabase({url:databaseUrl,maxConnections:8});
    const suffix=randomUUID();
    let userId:string|undefined;
    let workspaceId:string|undefined;
    let businessId:string|undefined;
    const batchIds:string[]=[];
    const rowIds:string[]=[];
    const invoiceIds:string[]=[];
    const expenseIds:string[]=[];
    const repo=createPostgresBankReconciliationRepository(db);
    const run=async<T extends unknown[]=Array<Record<string,unknown>>>(query:string,params:Array<string|number|null>=[])=>db.sql.unsafe<T>(query,params as never);
    try{
      const userRows=await run<Array<{id:string}>>("INSERT INTO users (email,password_hash,full_name) VALUES ($1,'test-hash','Bank Accountant') RETURNING id",["bank-match-"+suffix+"@example.test"]);
      userId=userRows[0]!.id;
      const workspace=await createPostgresWorkspaceRepository(db).createForUser({userId,name:"Bank Match Practice "+suffix});
      workspaceId=workspace.id;
      const business=await createPostgresBusinessesRepository(db).createForWorkspace({userId,workspaceId,name:"Bank Match Client "+suffix});
      businessId=business!.id;
      const hash=suffix.replaceAll("-","").padEnd(64,"a").slice(0,64);
      const batchRows=await run<Array<{id:string}>>(
        "INSERT INTO accountant_import_batches (workspace_id,business_id,uploaded_by,source_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows) VALUES ($1,$2,$3,'BANK_STATEMENT','bank.csv',$4,$5,100,'[]'::jsonb,'COMPLETED',3,3) RETURNING id",
        [workspaceId,businessId,userId,"db-fixture://bank/"+suffix,hash]
      );
      const batchId=batchRows[0]!.id;batchIds.push(batchId);
      async function addBankEntry(input:{date:string;reference:string;debit:string;credit:string;narration:string;balance:string}) {
        const rows=await run<Array<{id:string}>>(
          "INSERT INTO accountant_import_rows (workspace_id,business_id,batch_id,row_number,raw_data,normalized_data,status) VALUES ($1,$2,$3,$4,'{}'::jsonb,'{}'::jsonb,'IMPORTED') RETURNING id",
          [workspaceId!,businessId!,batchId,rowIds.length+2]
        );
        const rowId=rows[0]!.id;rowIds.push(rowId);
        const entries=await run<Array<{id:string}>>(
          "INSERT INTO bank_statement_entries (workspace_id,business_id,batch_id,import_row_id,currency,transaction_date,narration,reference,debit_minor,credit_minor,running_balance_minor,classification,fingerprint) VALUES ($1,$2,$3,$4,'KES',$5,$6,$7,$8,$9,$10,'UNCLASSIFIED',$11) RETURNING id",
          [workspaceId!,businessId!,batchId,rowId,input.date,input.narration,input.reference,input.debit,input.credit,input.balance,rowId.replaceAll("-", "")]
        );
        return entries[0]!.id;
      }
      const creditId=await addBankEntry({date:"2026-11-10",reference:"INV-BANK-01",debit:"0",credit:"5000",narration:"Customer payment INV-BANK-01",balance:"5000"});
      const secondCreditId=await addBankEntry({date:"2026-11-11",reference:"INV-BANK-01",debit:"0",credit:"5000",narration:"Second customer payment",balance:"10000"});
      const debitId=await addBankEntry({date:"2026-11-12",reference:"SUP-BANK-01",debit:"3000",credit:"0",narration:"ABC Stationers supplier payment",balance:"7000"});
      const invoices=await run<Array<{id:string}>>(
        "INSERT INTO invoices (business_id,invoice_number,customer_name,amount_due_minor,currency,issue_date,due_date,payment_reference,description,status) VALUES ($1,$2,'Bank Match Customer',5000,'KES','2026-11-01','2026-11-30','INV-BANK-01','Exact bank evidence','OPEN') RETURNING id",
        [businessId,"INV-BANK-"+suffix]
      );
      const invoiceId=invoices[0]!.id;invoiceIds.push(invoiceId);
      const categories=await run<Array<{id:string}>>(
        "INSERT INTO expense_categories (business_id,name,is_default,is_active,created_by) VALUES ($1,$2,false,true,$3) RETURNING id",
        [businessId,"Bank Match Supplies "+suffix,userId]
      );
      const expenses=await run<Array<{id:string}>>(
        "INSERT INTO expenses (business_id,category_id,supplier,description,expense_date,amount_minor,currency,status,created_by) VALUES ($1,$2,'ABC Stationers','Office stationery','2026-11-09',3000,'KES','RECORDED',$3) RETURNING id",
        [businessId,categories[0]!.id,userId]
      );
      const expenseId=expenses[0]!.id;expenseIds.push(expenseId);

      const mismatchedAmountBankId=await addBankEntry({date:"2026-11-13",reference:"INV-BANK-MISMATCH",debit:"0",credit:"6000",narration:"Customer payment amount mismatch",balance:"13000"});
      const initial=await repo.get(businessId,"2026-11",userId);
      expect(initial?.bankEntries).toHaveLength(4);
      expect(initial?.suggestions).toEqual(expect.arrayContaining([
        expect.objectContaining({bankEntryId:creditId,targetType:"INVOICE",targetId:invoiceId,confidence:"REFERENCE_AND_AMOUNT"}),
        expect.objectContaining({bankEntryId:debitId,targetType:"EXPENSE",targetId:expenseId,confidence:"REFERENCE_AND_AMOUNT"}),
      ]));
      expect(await repo.get(businessId,"2026-11",randomUUID())).toBeNull();

      // The database trigger rejects wrong-direction and cross-period evidence even if API validation is bypassed.
      await expect(db.sql.unsafe(
        "INSERT INTO bank_reconciliation_matches (workspace_id,business_id,period,bank_entry_id,target_type,invoice_id,status,note,matched_by,matched_at) VALUES ($1,$2,'2026-11',$3,'INVOICE',$4,'CONFIRMED','Direct invalid direction',$5,now())",
        [workspaceId,businessId,debitId,invoiceId,userId]
      )).rejects.toThrow(/Only a bank credit can be linked to an invoice/);
      await expect(db.sql.unsafe(
        "INSERT INTO bank_reconciliation_matches (workspace_id,business_id,period,bank_entry_id,target_type,invoice_id,status,note,matched_by,matched_at) VALUES ($1,$2,'2026-10',$3,'INVOICE',$4,'CONFIRMED','Direct invalid period',$5,now())",
        [workspaceId,businessId,creditId,invoiceId,userId]
      )).rejects.toThrow(/period must equal the statement entry period/);
      await expect(repo.confirm({businessId,period:"2026-11",userId,bankEntryId:mismatchedAmountBankId,targetType:"INVOICE",targetId:invoiceId,note:"Amount mismatch must stay unmatched"})).rejects.toBeInstanceOf(ConflictError);
      await expect(repo.confirm({businessId,period:"2026-11",userId,bankEntryId:debitId,targetType:"INVOICE",targetId:invoiceId,note:"Wrong direction"})).rejects.toBeInstanceOf(ConflictError);
      await expect(repo.confirm({businessId,period:"2026-11",userId,bankEntryId:creditId,targetType:"INVOICE",targetId:invoiceId,note:"Exact invoice payment link"})).resolves.toMatchObject({status:"CONFIRMED"});
      await expect(repo.confirm({businessId,period:"2026-11",userId,bankEntryId:creditId,targetType:"INVOICE",targetId:invoiceId,note:"Duplicate exact invoice link"})).rejects.toBeInstanceOf(ConflictError);
      await expect(repo.confirm({businessId,period:"2026-11",userId,bankEntryId:secondCreditId,targetType:"INVOICE",targetId:invoiceId,note:"Same invoice second bank row"})).rejects.toBeInstanceOf(ConflictError);
      await expect(repo.confirm({businessId,period:"2026-11",userId,bankEntryId:debitId,targetType:"EXPENSE",targetId:expenseId,note:"Exact supplier debit match"})).resolves.toMatchObject({status:"CONFIRMED"});

      const beforeUnlink=await repo.get(businessId,"2026-11",userId);
      const invoiceMatch=beforeUnlink!.matches.find(match=>match.bankEntryId===creditId)!;
      await expect(repo.unlink({businessId,period:"2026-11",userId,matchId:invoiceMatch.id,reason:"Accountant corrected the bank reference"})).resolves.toMatchObject({status:"UNLINKED"});
      const afterUnlink=await repo.get(businessId,"2026-11",userId);
      expect(afterUnlink?.matches.find(match=>match.id===invoiceMatch.id)?.status).toBe("UNLINKED");
      await expect(repo.unlink({businessId,period:"2026-11",userId,matchId:invoiceMatch.id,reason:"Duplicate unlink attempt"})).rejects.toBeInstanceOf(ConflictError);

      // Two concurrent bank rows cannot claim the same invoice.
      const concurrent=await Promise.allSettled([
        repo.confirm({businessId,period:"2026-11",userId,bankEntryId:creditId,targetType:"INVOICE",targetId:invoiceId,note:"Concurrent match one"}),
        repo.confirm({businessId,period:"2026-11",userId,bankEntryId:secondCreditId,targetType:"INVOICE",targetId:invoiceId,note:"Concurrent match two"}),
      ]);
      expect(concurrent.filter(result=>result.status==="fulfilled")).toHaveLength(1);
      expect(concurrent.filter(result=>result.status==="rejected")).toHaveLength(1);

      const lockedBankId=await addBankEntry({date:"2026-12-02",reference:"LOCKED-INV-02",debit:"0",credit:"7000",narration:"Locked period credit",balance:"17000"});
      const lockedInvoice=await run<Array<{id:string}>>(
        "INSERT INTO invoices (business_id,invoice_number,amount_due_minor,currency,issue_date,due_date,payment_reference,status) VALUES ($1,$2,7000,'KES','2026-12-01','2026-12-31','LOCKED-INV-02','OPEN') RETURNING id",
        [businessId,"LOCKED-INV-"+suffix]
      );
      const locked=await run<Array<{id:string}>>(
        "INSERT INTO month_end_closes (workspace_id,business_id,period,status,created_by,updated_by) VALUES ($1,$2,'2026-12','CLOSED',$3,$3) RETURNING id",
        [workspaceId,businessId,userId]
      );
      await expect(repo.confirm({businessId,period:"2026-12",userId,bankEntryId:lockedBankId,targetType:"INVOICE",targetId:lockedInvoice[0]!.id,note:"Should be blocked by lock"})).rejects.toThrow(/locked|submitted/i);
      expect(locked[0]?.id).toBeTruthy();

      const audit=await run<Array<{count:number}>>(
        "SELECT count(*)::int AS count FROM audit_events WHERE business_id=$1 AND action IN ('BANK_RECONCILIATION_MATCH_CONFIRMED','BANK_RECONCILIATION_MATCH_UNLINKED')",
        [businessId]
      );
      expect(audit[0]!.count).toBeGreaterThanOrEqual(3);
      const allocations=await run<Array<{count:number}>>("SELECT count(*)::int AS count FROM allocations WHERE business_id=$1",[businessId]);
      expect(allocations[0]!.count).toBe(0);
    } finally {
      if(businessId){
        await db.sql.unsafe("DELETE FROM bank_reconciliation_matches WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM month_end_closes WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM expenses WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM expense_categories WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM invoices WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM bank_statement_entries WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM accountant_import_rows WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM accountant_import_batches WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM audit_events WHERE business_id=$1",[businessId]);
        await db.sql.unsafe("DELETE FROM businesses WHERE id=$1",[businessId]);
      }
      if(workspaceId)await db.sql.unsafe("DELETE FROM workspaces WHERE id=$1",[workspaceId]);
      if(userId)await db.sql.unsafe("DELETE FROM users WHERE id=$1",[userId]);
      await db.close();
    }
  });
});
