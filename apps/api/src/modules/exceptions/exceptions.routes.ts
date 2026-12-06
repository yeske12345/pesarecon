import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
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
import { assignExceptionBody, bulkExceptionBody, bulkIdempotencyKeyHeader, exceptionBusinessParams, exceptionParams, exceptionQuery, resolveExceptionBody } from "./exceptions.schemas.js";

export interface ExceptionsRoutesOptions { authService?: AuthService; exceptionsService?: ExceptionsService; bulkExceptionsService?: BulkExceptionsRepository; notificationsService?: NotificationsService; webhookPublisher?: WebhookPublisher; }
const routes: FastifyPluginAsync<ExceptionsRoutesOptions> = async (app,options={}) => {
  let service=options.exceptionsService;
  const getService=():ExceptionsService=>{
    if(service)return service;
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    service=createExceptionsService(createPostgresExceptionsRepository(app.db as DatabaseClient));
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
    await options.webhookPublisher?.publish({
      businessId, eventType: "exception.assigned",
      dedupeKey: ["exception.assigned", exception.id, body.assignedTo].join(":"),
      payload: { exceptionId: exception.id, assignedTo: body.assignedTo, status: exception.status },
    }).catch((error) => app.log.warn({ businessId, eventType: "exception.assigned", error: error instanceof Error ? error.name : "unknown" }, "Webhook outbox publish failed."));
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
