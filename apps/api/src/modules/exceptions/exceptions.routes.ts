import multipart from "@fastify/multipart";
import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, PayloadTooLargeError, RateLimitedError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { createPostgresRateLimiter, type PostgresRateLimiter } from "../../lib/rate-limit.js";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import type { NotificationsService } from "../notifications/notifications.service.js";
import type { WebhookPublisher } from "../api-access/webhook-delivery.js";
import { createPostgresBulkExceptionsRepository, type BulkExceptionsRepository } from "./exceptions.bulk.js";
import { createPostgresExceptionsRepository } from "./exceptions.repository.js";
import type { ExceptionsService } from "./exceptions.service.js";
import { createExceptionsService } from "./exceptions.service.js";
import { assignExceptionBody, bulkExceptionBody, bulkIdempotencyKeyHeader, exceptionBusinessParams, exceptionParams, exceptionEvidenceFileParams, exceptionQuery, resolveExceptionBody, voidExceptionEvidenceBody } from "./exceptions.schemas.js";
import { createPostgresExceptionEvidenceRepository } from "./exception-evidence.repository.js";
import { createExceptionEvidenceService, EXCEPTION_EVIDENCE_MAX_BYTES, type ExceptionEvidenceService } from "./exception-evidence.service.js";

export interface ExceptionsRoutesOptions { authService?: AuthService; exceptionsService?: ExceptionsService; bulkExceptionsService?: BulkExceptionsRepository; notificationsService?: NotificationsService; webhookPublisher?: WebhookPublisher; evidenceService?: ExceptionEvidenceService; evidenceUploadLimiter?: Pick<PostgresRateLimiter,"check">; }
const routes: FastifyPluginAsync<ExceptionsRoutesOptions> = async (app,options={}) => {
  const evidenceMaxUpload=Math.min(app.config.IMPORT_MAX_FILE_SIZE_BYTES,EXCEPTION_EVIDENCE_MAX_BYTES);
  await app.register(multipart,{preservePath:true,limits:{fileSize:evidenceMaxUpload,files:1,fields:0,parts:1}});
  let evidenceService=options.evidenceService;
  const getEvidenceService=():ExceptionEvidenceService=>{
    if(evidenceService)return evidenceService;
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    evidenceService=createExceptionEvidenceService(
      createPostgresExceptionEvidenceRepository(app.db as DatabaseClient),
      {uploadDirectory:app.config.IMPORT_UPLOAD_DIRECTORY,maxFileSizeBytes:evidenceMaxUpload}
    );
    return evidenceService;
  };
  const evidenceLimiter=options.evidenceUploadLimiter ?? createPostgresRateLimiter({
    getDb:()=>{if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");return app.db;},
    namespace:"exception_evidence_upload",limit:20,windowMs:60_000,
  });
  async function enforceEvidenceLimit(key:string){
    const decision=await evidenceLimiter.check(key);
    if(!decision.allowed)throw new RateLimitedError("Too many evidence uploads. Try again shortly.");
  }
  function safeEvidenceFilename(filename:string){
    const safe=filename.replace(/[^\x20-\x7e]/g,"_").replace(/["\\]/g,"_");
    return safe || "evidence";
  }
  let service=options.exceptionsService;
  const getService=():ExceptionsService=>{
    if(service)return service;
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    service=createExceptionsService(createPostgresExceptionsRepository(app.db as DatabaseClient, options.webhookPublisher));
    return service;
  };
  let bulkService=options.bulkExceptionsService;
  const getBulkService=():BulkExceptionsRepository=>{
    if(bulkService)return bulkService;
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    bulkService=createPostgresBulkExceptionsRepository(app.db as DatabaseClient);
    return bulkService;
  };
  const authenticate=options.authService?createAuthenticateHook(()=>options.authService!):createAuthenticateHook();

  app.get("/businesses/:businessId/exceptions",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(exceptionBusinessParams,request.params);
    const filters=parseQuery(exceptionQuery,request.query);
    const exceptions=await getService().listForBusiness(businessId,request.auth.userId,filters);
    if(!exceptions)throw new NotFoundError("Business not found or access denied.");
    return {data:{exceptions}};
  });

  app.get("/businesses/:businessId/exceptions/:exceptionId/evidence",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,exceptionId}=parseParams(exceptionParams,request.params);
    const evidence=await getEvidenceService().list(businessId,exceptionId,request.auth.userId);
    return {data:{evidence}};
  });

  app.post("/businesses/:businessId/exceptions/:exceptionId/evidence",{preHandler:[authenticate]},async(request,reply)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,exceptionId}=parseParams(exceptionParams,request.params);
    await enforceEvidenceLimit(`user:${request.auth.userId}:ip:${request.ip}`);
    const part=await request.file();
    if(!part || part.fieldname!=="file")throw new ValidationError("Attach one evidence file to upload.");
    let buffer:Buffer;
    try{buffer=await part.toBuffer();}catch(error){
      if(part.file.truncated)throw new PayloadTooLargeError("The evidence file exceeds the maximum permitted size.");
      throw error;
    }
    if(part.file.truncated)throw new PayloadTooLargeError("The evidence file exceeds the maximum permitted size.");
    const evidence=await getEvidenceService().upload({
      businessId,exceptionId,userId:request.auth.userId,
      filename:part.filename,mimetype:part.mimetype,buffer,
    });
    return reply.status(201).send({data:{evidence}});
  });

  app.get("/businesses/:businessId/exceptions/:exceptionId/evidence/:fileId",{preHandler:[authenticate]},async(request,reply)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,exceptionId,fileId}=parseParams(exceptionEvidenceFileParams,request.params);
    const file=await getEvidenceService().getFile(businessId,exceptionId,fileId,request.auth.userId);
    reply.header("content-type",file.contentType);
    reply.header("content-disposition",`attachment; filename="${safeEvidenceFilename(file.fileName)}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    reply.header("cache-control","private, no-store");
    reply.header("x-content-type-options","nosniff");
    return reply.send(file.buffer);
  });

  app.post("/businesses/:businessId/exceptions/:exceptionId/evidence/:fileId/void",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,exceptionId,fileId}=parseParams(exceptionEvidenceFileParams,request.params);
    const body=parseBody(voidExceptionEvidenceBody,request.body);
    const evidence=await getEvidenceService().voidFile({businessId,exceptionId,fileId,userId:request.auth.userId,reason:body.reason});
    return {data:{evidence}};
  });

  app.post("/businesses/:businessId/exceptions/:exceptionId/assign",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,exceptionId}=parseParams(exceptionParams,request.params);
    const body=parseBody(assignExceptionBody,request.body);
    const exception=await getService().assign({businessId,exceptionId,userId:request.auth.userId,assignedTo:body.assignedTo});
    if(!exception)throw new NotFoundError("Exception not found or access denied.");
    void options.notificationsService?.dispatch({
      businessId, eventType: "EXCEPTION_ASSIGNED", actorUserId: request.auth.userId,
      payloadSummary: { exceptionId: exception.id, status: exception.status },
      parameters: [exception.id, exception.assignedToName ?? "A team member"],
    }).catch((error) => app.log.warn({ businessId, eventType: "EXCEPTION_ASSIGNED", error: error instanceof Error ? error.name : "unknown" }, "Notification dispatch failed."));
    return {data:{exception}};
  });

  app.post("/businesses/:businessId/exceptions/:exceptionId/resolve",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,exceptionId}=parseParams(exceptionParams,request.params);
    const body=parseBody(resolveExceptionBody,request.body);
    const exception=await getService().resolve({businessId,exceptionId,userId:request.auth.userId,note:body.note,status:"RESOLVED"});
    if(!exception)throw new NotFoundError("Exception not found or access denied.");
    return {data:{exception}};
  });

  app.post("/businesses/:businessId/exceptions/:exceptionId/dismiss",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId,exceptionId}=parseParams(exceptionParams,request.params);
    const body=parseBody(resolveExceptionBody,request.body);
    const exception=await getService().resolve({businessId,exceptionId,userId:request.auth.userId,note:body.note,status:"DISMISSED"});
    if(!exception)throw new NotFoundError("Exception not found or access denied.");
    return {data:{exception}};
  });

  app.post("/businesses/:businessId/exceptions/bulk",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(exceptionBusinessParams,request.params);
    const body=parseBody(bulkExceptionBody,request.body);
    const rawKey=request.headers["idempotency-key"];
    const key=bulkIdempotencyKeyHeader.safeParse(rawKey);
    if(!key.success)throw new ValidationError("A valid Idempotency-Key header is required.");
    const result=await getBulkService().execute({
      businessId,userId:request.auth.userId,idempotencyKey:key.data,action:body.action,exceptionIds:body.exceptionIds,
      ...(body.action==="ASSIGN"?{assignedTo:body.assignedTo}:{note:body.note}),
    });
    if(!result)throw new NotFoundError("Business not found or you do not have permission to manage its exceptions.");
    return {data:{result}};
  });
};
export default routes;
