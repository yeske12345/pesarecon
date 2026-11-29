import type { DatabaseClient } from "@ujumu/database";
import { NotFoundError, ServiceUnavailableError } from "@ujumu/shared";
import type { FastifyPluginAsync } from "fastify";
import { parseParams, parseQuery } from "../../lib/validation.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
import { createPostgresLedgerRepository } from "./ledger.repository.js";
import type { LedgerService } from "./ledger.service.js";
import { createLedgerService } from "./ledger.service.js";
import { ledgerBusinessParams, ledgerTransactionQuery } from "./ledger.schemas.js";
export interface LedgerRoutesOptions { authService?: AuthService; ledgerService?: LedgerService; }
const routes:FastifyPluginAsync<LedgerRoutesOptions>=async(app,options={})=>{
  let service=options.ledgerService;
  const getService=():LedgerService=>{if(service)return service;if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");service=createLedgerService(createPostgresLedgerRepository(app.db as DatabaseClient));return service;};
  const authenticate=options.authService?createAuthenticateHook(()=>options.authService!):createAuthenticateHook();
  app.get("/businesses/:businessId/transactions",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(ledgerBusinessParams,request.params);
    const filters=parseQuery(ledgerTransactionQuery,request.query);
    const result=await getService().listTransactions(businessId,request.auth.userId,filters);
    if(!result)throw new NotFoundError("Business not found or access denied.");
    return {data:result};
  });
  app.get("/businesses/:businessId/dashboard",{preHandler:[authenticate]},async(request)=>{
    if(!request.auth)throw new UnauthorizedError();
    const {businessId}=parseParams(ledgerBusinessParams,request.params);
    const result=await getService().dashboard(businessId,request.auth.userId);
    if(!result)throw new NotFoundError("Business not found or access denied.");
    return {data:result};
  });
};
export default routes;
