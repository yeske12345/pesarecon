import { randomUUID } from "node:crypto";
import { createDatabase } from "@ujumu/database";
import { ConflictError } from "@ujumu/shared";
import { describe, expect, it } from "vitest";
import { createPostgresBusinessesRepository } from "../businesses/businesses.repository.js";
import { createPostgresWorkspaceRepository } from "../workspaces/workspaces.repository.js";
import { createPostgresExceptionEvidenceRepository } from "./exception-evidence.repository.js";

const databaseUrl=process.env.DATABASE_URL;
const describeDb=databaseUrl?describe:describe.skip;

describeDb("exception evidence PostgreSQL integration",()=>{
  it("keeps evidence tenant-scoped, role-protected, immutable after void and audited",async()=>{
    if(!databaseUrl)throw new Error("DATABASE_URL is required.");
    const database=createDatabase({url:databaseUrl,maxConnections:4});
    const suffix=randomUUID();
    const users:string[]=[];
    const businesses:string[]=[];
    let workspaceId:string|undefined;
    try{
      for(const role of ["owner","viewer","outsider"]){
        const [user]=await database.sql.unsafe<{id:string}[]>(
          "INSERT INTO users(email,password_hash,full_name) VALUES ($1,'test-hash','Exception Evidence Test') RETURNING id",
          [role+"-"+suffix+"@example.test"]
        );
        users.push(user!.id);
      }
      const workspace=await createPostgresWorkspaceRepository(database).createForUser({
        userId:users[0]!,name:"Exception Evidence Workspace "+suffix,
      });
      workspaceId=workspace.id;
      await database.sql.unsafe(
        "INSERT INTO workspace_memberships(workspace_id,user_id,role) VALUES ($1,$2,'MEMBER')",
        [workspace.id,users[1]!]
      );
      const businessesRepository=createPostgresBusinessesRepository(database);
      for(const name of ["Evidence Client","Different Evidence Client"]){
        const business=await businessesRepository.createForWorkspace({
          userId:users[0]!,workspaceId:workspace.id,name:name+" "+suffix,
        });
        businesses.push(business!.id);
      }
      await database.sql.unsafe(
        "INSERT INTO business_memberships(business_id,user_id,role) VALUES ($1,$2,'VIEWER')",
        [businesses[0]!,users[1]!]
      );
      const [exception]=await database.sql.unsafe<{id:string}[]>(
        "INSERT INTO exceptions(business_id,exception_type,status,priority,description) VALUES ($1,'UNMATCHED_PAYMENT','OPEN','MEDIUM','Payment has no invoice match.') RETURNING id",
        [businesses[0]!]
      );
      const [closedException]=await database.sql.unsafe<{id:string}[]>(
        "INSERT INTO exceptions(business_id,exception_type,status,priority,description) VALUES ($1,'UNMATCHED_PAYMENT','RESOLVED','LOW','Already resolved.') RETURNING id",
        [businesses[0]!]
      );
      const repository=createPostgresExceptionEvidenceRepository(database);
      const input={
        businessId:businesses[0]!,exceptionId:exception!.id,userId:users[0]!,
        storageKey:randomUUID()+".pdf",fileName:"bank-statement.pdf",contentType:"application/pdf",
        fileHash:"a".repeat(64),sizeBytes:1024,
      };
      const uploaded=await repository.add(input);
      expect(uploaded).toMatchObject({
        businessId:businesses[0],exceptionId:exception!.id,fileName:"bank-statement.pdf",
        uploadedBy:users[0],voidedAt:null,
      });
      await expect(repository.list(businesses[0]!,exception!.id,users[1]!)).resolves.toMatchObject([
        expect.objectContaining({id:uploaded!.id,fileName:"bank-statement.pdf"}),
      ]);
      await expect(repository.list(businesses[0]!,exception!.id,users[2]!)).resolves.toBeNull();
      await expect(repository.add({...input,storageKey:randomUUID()+".pdf",userId:users[1]!})).resolves.toBeNull();
      await expect(repository.findFile(businesses[1]!,exception!.id,uploaded!.id,users[0]!)).resolves.toBeNull();
      await expect(repository.add({...input,exceptionId:closedException!.id,storageKey:randomUUID()+".pdf"})).rejects.toBeInstanceOf(ConflictError);

      const file=await repository.findFile(businesses[0]!,exception!.id,uploaded!.id,users[1]!);
      expect(file?.storageKey).toBe(input.storageKey);
      const voided=await repository.voidFile({
        businessId:businesses[0]!,exceptionId:exception!.id,fileId:uploaded!.id,
        userId:users[0]!,reason:"Wrong reporting period; preserve original record.",
      });
      expect(voided).toMatchObject({voidedBy:users[0],voidReason:"Wrong reporting period; preserve original record."});
      await expect(repository.findFile(businesses[0]!,exception!.id,uploaded!.id,users[0]!)).resolves.toBeNull();
      await expect(repository.list(businesses[0]!,exception!.id,users[0]!)).resolves.toEqual([]);
      const [stored]=await database.sql.unsafe<{count:number}[]>(
        "SELECT count(*)::int AS count FROM exception_evidence WHERE business_id=$1 AND exception_id=$2 AND id=$3 AND voided_at IS NOT NULL",
        [businesses[0]!,exception!.id,uploaded!.id]
      );
      expect(stored?.count).toBe(1);
      const [audit]=await database.sql.unsafe<{count:number}[]>(
        "SELECT count(*)::int AS count FROM audit_events WHERE business_id=$1 AND entity_type='EXCEPTION' AND entity_id=$2 AND action IN ('EXCEPTION_EVIDENCE_UPLOADED','EXCEPTION_EVIDENCE_VOIDED')",
        [businesses[0]!,exception!.id]
      );
      expect(audit?.count).toBe(2);
      await expect(repository.voidFile({
        businessId:businesses[0]!,exceptionId:exception!.id,fileId:uploaded!.id,
        userId:users[0]!,reason:"Duplicate removal.",
      })).resolves.toBeNull();
    }finally{
      for(const businessId of businesses){
        await database.sql.unsafe("DELETE FROM audit_events WHERE business_id=$1",[businessId]);
        await database.sql.unsafe("DELETE FROM exception_evidence WHERE business_id=$1",[businessId]);
        await database.sql.unsafe("DELETE FROM exceptions WHERE business_id=$1",[businessId]);
        await database.sql.unsafe("DELETE FROM businesses WHERE id=$1",[businessId]);
      }
      if(workspaceId)await database.sql.unsafe("DELETE FROM workspaces WHERE id=$1",[workspaceId]);
      for(const userId of users)await database.sql.unsafe("DELETE FROM users WHERE id=$1",[userId]);
      await database.close();
    }
  });
});
