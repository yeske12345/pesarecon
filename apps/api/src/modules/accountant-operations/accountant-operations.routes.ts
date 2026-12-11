import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import { ConflictError, NotFoundError, PayloadTooLargeError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { extname } from "node:path";
import { z } from "zod";
import { parseBody, parseParams } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresAccountantOperationsRepository } from "./accountant-operations.repository.js";
import { createPostgresBankReconciliationRepository } from "./bank-reconciliation.repository.js";
import { createAccountantOperationsService, type AccountantOperationsService } from "./accountant-operations.service.js";
import type { AccountantImportSource } from "./accountant-operations.domain.js";

export interface AccountantOperationsRoutesOptions { authService?:AuthService; accountantOperationsService?:AccountantOperationsService; }
const businessParams=z.object({businessId:z.string().uuid()});
const importParams=z.object({businessId:z.string().uuid(),batchId:z.string().uuid()});
const workspaceParams=z.object({workspaceId:z.string().uuid()});
const closeParams=z.object({businessId:z.string().uuid(),period:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)});
const sourceSchema=z.enum(["BANK_STATEMENT","ETIMS_SALES","ETIMS_PURCHASES"]);
const closeBody=z.object({workspaceId:z.string().uuid(),status:z.enum(["NOT_STARTED","IN_REVIEW","READY_FOR_FILING","CLOSED"]),notes:z.string().max(4000).nullable().optional()}).strict();
const periodQuery=z.object({period:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)});
const bankMatchParams=z.object({businessId:z.string().uuid(),matchId:z.string().uuid()});
const bankMatchBody=z.object({period:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),bankEntryId:z.string().uuid(),targetType:z.enum(["INVOICE","EXPENSE"]),targetId:z.string().uuid(),note:z.string().trim().min(4).max(2000)}).strict();
const bankUnlinkBody=z.object({period:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),reason:z.string().trim().min(4).max(2000)}).strict();
const evidenceReviewBody=z.object({
  period:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  reviewType:z.enum(["MPESA_SETTLEMENT","ETIMS_BANK","BANK_ENTRY","ETIMS_RECORD","BANK_STATEMENT"]),
  status:z.enum(["CONFIRMED","EXPLAINED"]),
  bankEntryId:z.string().uuid().nullable().optional(),
  etimsRecordId:z.string().uuid().nullable().optional(),
  batchId:z.string().uuid().nullable().optional(),
  matchedMpesaTransactionIds:z.array(z.string().uuid()).max(100).optional(),
  note:z.string().trim().min(4).max(2000),
}).strict();
function validateFile(filename:string,mimetype:string):void {
  const extension=extname(filename).toLowerCase();
  const csv=new Set(["text/csv","application/csv","application/vnd.ms-excel","text/plain","application/octet-stream"]);
  const xlsx=new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/octet-stream"]);
  if((extension===".csv"&&csv.has(mimetype))||(extension===".xlsx"&&xlsx.has(mimetype)))return;
  throw new ValidationError("The file extension and content type must match a CSV or XLSX file.");
}
const routes:FastifyPluginAsync<AccountantOperationsRoutesOptions>=async(app,options={})=>{
  await app.register(multipart,{limits:{fileSize:app.config.IMPORT_MAX_FILE_SIZE_BYTES,files:1,fields:1,parts:2,fieldSize:128}});
  let service=options.accountantOperationsService;
  const getService=():AccountantOperationsService=>{
    if(service)return service;
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    service=createAccountantOperationsService(createPostgresAccountantOperationsRepository(app.db as DatabaseClient),{
      uploadDirectory:app.config.IMPORT_UPLOAD_DIRECTORY,maxFileSizeBytes:app.config.IMPORT_MAX_FILE_SIZE_BYTES,
      maxRows:app.config.IMPORT_MAX_ROWS,maxColumns:app.config.IMPORT_MAX_COLUMNS,
    });
    return service;
  };
  const authenticate=options.authService?createAuthenticateHook(()=>options.authService!):createAuthenticateHook();

  app.post("/businesses/:businessId/accountant-imports",{preHandler:[authenticate]},async(request,reply)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(businessParams,request.params);
    let sourceType:AccountantImportSource|undefined;
    let file:{filename:string;mimetype:string;buffer:Buffer}|undefined;
    try {
      for await(const part of request.parts()) {
        if(part.type==="field") {
          if(part.fieldname!=="sourceType"||typeof part.value!=="string")throw new ValidationError("Only the sourceType field is accepted with a statement file.");
          sourceType=sourceSchema.parse(part.value);
        } else {
          if(part.fieldname!=="file"||file){part.file.resume();throw new ValidationError("Upload exactly one CSV or XLSX file using the file field.");}
          const buffer=await part.toBuffer();
          if(part.file.truncated)throw new PayloadTooLargeError();
          validateFile(part.filename,part.mimetype);
          file={filename:part.filename,mimetype:part.mimetype,buffer};
        }
      }
    } catch(error) {
      if(error instanceof Error&&error.name==="RequestFileTooLargeError")throw new PayloadTooLargeError();
      if(error instanceof Error&&["FilesLimitError","FieldsLimitError","PartsLimitError"].includes(error.name))throw new ValidationError("Upload one file and one source type.");
      if(error instanceof z.ZodError)throw new ValidationError("Choose Bank statement, eTIMS sales or eTIMS purchases.");
      throw error;
    }
    if(!sourceType||!file)throw new ValidationError("Choose a source type and attach a CSV or XLSX file.");
    const result=await getService().upload({businessId,userId:request.auth.userId,sourceType,filename:file.filename,buffer:file.buffer});
    return reply.status(201).send({data:result});
  });

  app.get("/businesses/:businessId/accountant-imports",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(businessParams,request.params);
    const batches=await getService().list(businessId,request.auth.userId);
    if(!batches)throw new NotFoundError("Business not found or access denied.");
    return {data:{batches}};
  });

  app.get("/businesses/:businessId/accountant-imports/:batchId",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,batchId}=parseParams(importParams,request.params);
    const preview=await getService().get(businessId,batchId,request.auth.userId);
    if(!preview)throw new NotFoundError("Import not found or access denied.");
    return {data:preview};
  });

  app.post("/businesses/:businessId/accountant-imports/:batchId/confirm",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,batchId}=parseParams(importParams,request.params);
    const batch=await getService().confirm(businessId,batchId,request.auth.userId);
    if(!batch)throw new NotFoundError("Import not found or access denied.");
    return {data:{batch}};
  });

  app.get("/businesses/:businessId/accountant-operations/reconciliation",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(businessParams,request.params);
    const query=parseBody(periodQuery,request.query);
    const result=await getService().reconcile(businessId,query.period,request.auth.userId);
    return {data:result};
  });

  app.post("/businesses/:businessId/accountant-operations/reviews",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(businessParams,request.params);
    const body=parseBody(evidenceReviewBody,request.body);
    const result=await getService().reviewEvidence({
      businessId,userId:request.auth.userId,period:body.period,reviewType:body.reviewType,status:body.status,
      bankEntryId:body.bankEntryId??null,etimsRecordId:body.etimsRecordId??null,batchId:body.batchId??null,
      matchedMpesaTransactionIds:body.matchedMpesaTransactionIds??[],note:body.note,
    });
    return {data:result};
  });

  app.get("/businesses/:businessId/accountant-operations/bank-reconciliation",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    const {businessId}=parseParams(businessParams,request.params);
    const query=parseBody(periodQuery,request.query);
    const result=await createPostgresBankReconciliationRepository(app.db as DatabaseClient).get(businessId,query.period,request.auth.userId);
    if(!result)throw new NotFoundError("Business not found or access denied.");
    return {data:result};
  });

  app.post("/businesses/:businessId/accountant-operations/bank-reconciliation/matches",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    const {businessId}=parseParams(businessParams,request.params);
    const body=parseBody(bankMatchBody,request.body);
    const result=await createPostgresBankReconciliationRepository(app.db as DatabaseClient).confirm({
      businessId,userId:request.auth.userId,period:body.period,bankEntryId:body.bankEntryId,
      targetType:body.targetType,targetId:body.targetId,note:body.note,
    });
    if(!result)throw new NotFoundError("Business not found or access denied.");
    return {data:result};
  });

  app.post("/businesses/:businessId/accountant-operations/bank-reconciliation/matches/:matchId/unlink",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    const {businessId,matchId}=parseParams(bankMatchParams,request.params);
    const body=parseBody(bankUnlinkBody,request.body);
    const result=await createPostgresBankReconciliationRepository(app.db as DatabaseClient).unlink({
      businessId,userId:request.auth.userId,period:body.period,matchId,reason:body.reason,
    });
    if(!result)throw new NotFoundError("Business not found or access denied.");
    return {data:result};
  });

  app.get("/workspaces/:workspaceId/month-end-closes",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    const {workspaceId}=parseParams(workspaceParams,request.params);
    const query=parseBody(periodQuery,request.query);
    const businesses=await getService().closeOverview(workspaceId,query.period,request.auth.userId);
    if(!businesses)throw new NotFoundError("Workspace not found or access denied.");
    return {data:{period:query.period,businesses,readyCount:businesses.filter(b=>b.readiness.ready).length,closedCount:businesses.filter(b=>b.status==="CLOSED").length}};
  });

  app.put("/businesses/:businessId/month-end-closes/:period",{preHandler:[authenticate]},async request=>{
    if(!request.auth)throw new UnauthorizedError();
    const params=parseParams(closeParams,request.params);
    const body=parseBody(closeBody,request.body);
    try {
      const result=await getService().updateClose({businessId:params.businessId,period:params.period,userId:request.auth.userId,workspaceId:body.workspaceId,status:body.status,notes:body.notes??null});
      return {data:result};
    } catch(error) {
      if(error instanceof ConflictError)throw error;
      throw error;
    }
  });
};
export default routes;
