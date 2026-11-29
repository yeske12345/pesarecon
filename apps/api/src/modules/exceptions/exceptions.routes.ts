import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseBody, parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresExceptionsRepository } from "./exceptions.repository.js";
import type { ExceptionsService } from "./exceptions.service.js";
import { createExceptionsService } from "./exceptions.service.js";
import { assignExceptionBody, exceptionBusinessParams, exceptionParams, exceptionQuery, resolveExceptionBody } from "./exceptions.schemas.js";

export interface ExceptionsRoutesOptions { authService?: AuthService; exceptionsService?: ExceptionsService; }
const routes: FastifyPluginAsync<ExceptionsRoutesOptions> = async (app,options={}) => {
  let service=options.exceptionsService;
  const getService=():ExceptionsService=>{
    if(service)return service;
    if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");
    service=createExceptionsService(createPostgresExceptionsRepository(app.db as DatabaseClient));
    return service;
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
};
export default routes;
