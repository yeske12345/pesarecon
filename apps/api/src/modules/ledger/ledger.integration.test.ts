import { randomUUID } from "node:crypto";
import { createDatabase } from "@ujumu/database";
import { describe, expect, it } from "vitest";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresInvoicesRepository } from "../invoices/invoices.repository.js";
import { createPostgresFinancialOperationsRepository } from "../financial-operations/financial-operations.repository.js";
import { createPostgresLedgerRepository } from "./ledger.repository.js";

const databaseUrl=process.env.DATABASE_URL;
const describeWithDatabase=databaseUrl?describe:describe.skip;

describeWithDatabase("ledger PostgreSQL read models",()=>{
  it("returns business-scoped transactions and server-calculated dashboard totals",async()=>{
    if(!databaseUrl)throw new Error("DATABASE_URL is required");
    const db=createDatabase({url:databaseUrl,maxConnections:4});
    const suffix=randomUUID();
    const userIds:string[]=[];
    let workspaceId:string|undefined;
    let businessId:string|undefined;
    try{
      for(const role of ["owner","viewer","outsider","admin"]){
        const [user]=await db.sql`INSERT INTO users (email,password_hash,full_name) VALUES (${role+suffix+"@example.test"},'hash','Ledger Test') RETURNING id`;
        userIds.push(user!.id);
      }
      const workspace=await createPostgresWorkspaceRepository(db).createForUser({userId:userIds[0]!,name:"Ledger "+suffix});
      workspaceId=workspace.id;
      await db.sql`INSERT INTO workspace_memberships (workspace_id,user_id,role) VALUES (${workspace.id},${userIds[1]!},'MEMBER'),(${workspace.id},${userIds[3]!},'ADMIN')`;
      const business=await createPostgresBusinessesRepository(db).createForWorkspace({userId:userIds[0]!,workspaceId:workspace.id,name:"Ledger Client "+suffix});
      businessId=business!.id;
      await db.sql`INSERT INTO business_memberships (business_id,user_id,role) VALUES (${business!.id},${userIds[1]!},'VIEWER')`;
      const account=await createPostgresBusinessesRepository(db).createPaymentAccount({businessId:business!.id,userId:userIds[0]!,accountType:"PAYBILL",accountIdentifier:"LEDGER-"+suffix,displayName:"Main Paybill"});
      const [batch]=await db.sql`INSERT INTO import_batches (business_id,payment_account_id,uploaded_by,import_type,original_filename,storage_key,file_hash,file_size_bytes,source_headers,status,total_rows,accepted_rows) VALUES (${business!.id},${account!.id},${userIds[0]!},'MPESA_TRANSACTIONS','statement.csv',${suffix+".csv"},${suffix.replaceAll("-","").padEnd(64,"a").slice(0,64)},100,'[]'::jsonb,'COMPLETED',1,1) RETURNING id`;
      const [row]=await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},2,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [transaction]=await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,payer_phone,account_reference,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${row!.id},${"LEDGER-"+suffix},'PAYMENT','CREDIT',10000,'KES','Jane Wanjiku','0712345678','INV-LEDGER','2026-11-10T08:00:00Z',${suffix}) RETURNING id`;
      const invoice=await createPostgresInvoicesRepository(db).createForBusiness({businessId:business!.id,userId:userIds[0]!,invoiceNumber:"INV-LEDGER-"+suffix,amountDueMinor:"8000",issueDate:"2026-11-01"});
      await createPostgresFinancialOperationsRepository(db).createManualAllocation({businessId:business!.id,userId:userIds[0]!,transactionId:transaction!.id,invoiceId:invoice!.id,amountMinor:"5000",idempotencyKey:"ledger-allocation-"+suffix});
      await db.sql`INSERT INTO exceptions (business_id,transaction_id,exception_type,status,priority,description) VALUES (${business!.id},${transaction!.id},'OVERPAYMENT','OPEN','HIGH','Unallocated customer excess requires review.')`;

      const [withdrawalRow]=await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},3,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [unlinkedReversalRow]=await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},4,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [linkedReversalRow]=await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},5,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [secondPaymentRow]=await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},6,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [secondPayment]=await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${secondPaymentRow!.id},${"LEDGER-PARTIAL-"+suffix},'PAYMENT','CREDIT',5000,'KES','Partial Test','2026-11-10T08:30:00Z',${"partial-"+suffix}) RETURNING id`;
      const [withdrawal]=await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${withdrawalRow!.id},${"LEDGER-WD-"+suffix},'OTHER','DEBIT',5000,'KES','Business Owner','2026-11-10T09:00:00Z',${"wd-"+suffix}) RETURNING id`;
      const [unlinkedReversal]=await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,account_reference,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${unlinkedReversalRow!.id},${"LEDGER-REV-"+suffix},'REVERSAL','DEBIT',2000,'KES','Safaricom','INV-LEDGER','2026-11-10T10:00:00Z',${"rev-"+suffix}) RETURNING id`;
      const [linkedReversal]=await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,account_reference,transaction_at,reversal_of_transaction_id,source_fingerprint) VALUES (${business!.id},${account!.id},${linkedReversalRow!.id},${"LEDGER-LREV-"+suffix},'REVERSAL','DEBIT',1000,'KES','Safaricom','INV-LEDGER','2026-11-10T11:00:00Z',${secondPayment!.id},${"lrev-"+suffix}) RETURNING id`;

      const repository=createPostgresLedgerRepository(db);
      const page=await repository.listTransactions(business!.id,userIds[0]!,{page:1,pageSize:25,search:"Jane",status:"PARTIALLY_ALLOCATED"});
      expect(page).toMatchObject({page:1,pageSize:25,total:1});
      expect(page!.items[0]).toMatchObject({id:transaction!.id,receiptCode:"LEDGER-"+suffix,payerName:"Jane Wanjiku",payerPhoneMasked:"••••5678",reference:"INV-LEDGER",accountLabel:"Main Paybill",amountMinor:"10000",allocatedMinor:"5000",unallocatedMinor:"5000",status:"PARTIALLY_ALLOCATED",sourceFilename:"statement.csv",sourceRowNumber:2});
      const allTransactions=await repository.listTransactions(business!.id,userIds[0]!,{page:1,pageSize:25});
      expect(allTransactions!.items.find((item)=>item.id===withdrawal!.id)?.status).toBe("OUTGOING");
      expect(allTransactions!.items.find((item)=>item.id===unlinkedReversal!.id)?.status).toBe("REVERSAL_REVIEW");
      expect(allTransactions!.items.find((item)=>item.id===linkedReversal!.id)?.status).toBe("LINKED_REVERSAL");
      expect(allTransactions!.items.find((item)=>item.id===secondPayment!.id)?.status).toBe("PARTIALLY_REVERSED");
      const dashboard=await repository.dashboard(business!.id,userIds[0]!);
      expect(dashboard?.summary).toMatchObject({totalImportedMinor:"15000",reversedMinor:"1000",matchedMinor:"5000",unmatchedMinor:"4000",outstandingInvoicesMinor:"3000",partialInvoicesCount:1,overpaymentsMinor:"5000",openExceptionsCount:2,completionBasisPoints:3571});
      expect(dashboard?.recentTransactions.some((item)=>item.id===transaction!.id)).toBe(true);
      expect(dashboard?.openExceptions[0]).toMatchObject({type:"OVERPAYMENT",amountMinor:"5000",severity:"HIGH"});
      await expect(repository.listTransactions(business!.id,userIds[1]!,{page:1,pageSize:25})).resolves.toMatchObject({total:5});
      await expect(repository.listTransactions(business!.id,userIds[3]!,{page:1,pageSize:25})).resolves.toMatchObject({total:5});
      await expect(repository.dashboard(business!.id,userIds[3]!)).resolves.toBeTruthy();
      await expect(repository.dashboard(business!.id,userIds[2]!)).resolves.toBeNull();
      await expect(repository.listTransactions(business!.id,userIds[2]!,{page:1,pageSize:25})).resolves.toBeNull();
      // A business-local calendar day can differ from Nairobi's day. The ledger filter
      // must use the client's configured timezone just as reconciliation does.
      await db.sql`UPDATE businesses SET timezone = 'America/Los_Angeles' WHERE id = ${business!.id}`;
      const [timezoneRow] = await db.sql`INSERT INTO import_rows (business_id,import_batch_id,row_number,raw_data,status,normalized_data) VALUES (${business!.id},${batch!.id},7,'{}'::jsonb,'IMPORTED','{}'::jsonb) RETURNING id`;
      const [timezoneTransaction] = await db.sql`INSERT INTO transactions (business_id,payment_account_id,import_row_id,receipt_code,transaction_type,direction,amount_minor,currency,payer_name,transaction_at,source_fingerprint) VALUES (${business!.id},${account!.id},${timezoneRow!.id},${"LEDGER-TZ-"+suffix},'PAYMENT','CREDIT',1000,'KES','Timezone Test','2026-11-10T00:30:00Z',${"timezone-"+suffix}) RETURNING id`;
      const businessLocalDay = await repository.listTransactions(business!.id,userIds[0]!,{page:1,pageSize:25,from:"2026-11-09",to:"2026-11-09"});
      expect(businessLocalDay?.items.some((item)=>item.id===timezoneTransaction!.id)).toBe(true);
    }finally{
      if(businessId){
        await db.sql`DELETE FROM exceptions WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM allocation_reversals WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM allocations WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM audit_events WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM transactions WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM invoices WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM import_rows WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM import_batches WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM payment_accounts WHERE business_id=${businessId}`;
        await db.sql`DELETE FROM businesses WHERE id=${businessId}`;
      }
      if(workspaceId)await db.sql`DELETE FROM workspaces WHERE id=${workspaceId}`;
      for(const id of userIds)await db.sql`DELETE FROM users WHERE id=${id}`;
      await db.close();
    }
  });
});
