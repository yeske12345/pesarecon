import { createHash, randomBytes } from "node:crypto";
import type { DatabaseClient } from "@ujumu/database";
import { PUBLIC_API_SCOPES, type PublicApiScope, RateLimitedError, ServiceUnavailableError, ValidationError } from "@ujumu/shared";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { createPostgresRateLimiter } from "../../lib/rate-limit.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { UnauthorizedError } from "../auth/auth.errors.js";
import type { AuthService } from "../auth/auth.service.js";
const uuid=z.string().uuid();
const businessParams=z.object({businessId:uuid});
const keyParams=z.object({businessId:uuid,keyId:uuid});
const keyBody=z.object({name:z.string().trim().min(2).max(100),scopes:z.array(z.enum(PUBLIC_API_SCOPES)).min(1).max(PUBLIC_API_SCOPES.length),businessIds:z.array(uuid).min(1).max(100).optional(),expiresAt:z.string().datetime({offset:true}).optional()}).strict();
const pageQuery=z.object({page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(50),since:z.string().date().optional(),until:z.string().date().optional()}).strict();
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
async function access(db:DatabaseClient,businessId:string,userId:string){
 const [r]=await db.sql`SELECT b.workspace_id AS "workspaceId",(wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) AS "canManage" FROM businesses b JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=${userId} LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=${userId} WHERE b.id=${businessId} AND b.is_active=true AND (wm.role IN ('OWNER','ADMIN') OR bm.user_id IS NOT NULL) LIMIT 1`;
 return r??null;
}
export const apiKeyManagementRoutes:FastifyPluginAsync<{authService?:AuthService}>=async(app,opts)=>{
 const auth=opts.authService?createAuthenticateHook(()=>opts.authService!):createAuthenticateHook();
 const db=()=>{if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");return app.db as DatabaseClient;};
 app.get("/businesses/:businessId/api-keys",{preHandler:[auth]},async req=>{
  if(!req.auth)throw new UnauthorizedError(); const {businessId}=businessParams.parse(req.params);
  const a=await access(db(),businessId,req.auth.userId); if(!a?.canManage)throw new UnauthorizedError("Business access denied.");
  const keys=await db().sql`SELECT k.id,k.name,k.key_prefix AS "keyPrefix",k.last_four AS "lastFour",k.scopes,k.status,k.expires_at AS "expiresAt",k.last_used_at AS "lastUsedAt",k.revoked_at AS "revokedAt",k.created_at AS "createdAt",COALESCE(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name)) FILTER(WHERE b.id IS NOT NULL),'[]'::jsonb) AS businesses FROM api_keys k JOIN api_key_businesses kb ON kb.api_key_id=k.id LEFT JOIN businesses b ON b.id=kb.business_id WHERE kb.business_id=${businessId} GROUP BY k.id ORDER BY k.created_at DESC,k.id LIMIT 200`;
  return {data:{apiKeys:keys}};
 });
 app.post("/businesses/:businessId/api-keys",{preHandler:[auth]},async(req,reply)=>{
  if(!req.auth)throw new UnauthorizedError();const {businessId}=businessParams.parse(req.params);const body=keyBody.parse(req.body);const database=()=>{if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");return app.db as DatabaseClient;};const a=await access(database(),businessId,req.auth.userId);if(!a?.canManage)throw new UnauthorizedError("Business access denied.");
  const ids=[...new Set(body.businessIds??[businessId])];if(!ids.includes(businessId))ids.unshift(businessId);
  const allowed=await database().sql`SELECT b.id,(wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')) AS ok FROM businesses b JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=${req.auth.userId} LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=${req.auth.userId} WHERE b.id=ANY(${ids}::uuid[]) AND b.workspace_id=${a.workspaceId} AND b.is_active=true AND (wm.role IN ('OWNER','ADMIN') OR bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT'))`;
  if(allowed.length!==ids.length||allowed.some(x=>!x.ok))throw new ValidationError("Each allowed business must be active, in this workspace and manageable by you.");
  const expiry=body.expiresAt?new Date(body.expiresAt):null;if(expiry&&(expiry<=new Date()||expiry.getTime()>Date.now()+730*86400000))throw new ValidationError("API key expiry must be within two years.");
  const secret="uj_live_"+randomBytes(32).toString("base64url");
  const created=await database().sql.begin(async tx=>{
   const [k]=await tx`INSERT INTO api_keys(workspace_id,name,key_prefix,last_four,secret_hash,scopes,expires_at,created_by) VALUES(${a.workspaceId},${body.name},${secret.slice(0,12)},${secret.slice(-4)},${hash(secret)},${body.scopes}::text[],${expiry?.toISOString()??null}::timestamptz,${req.auth!.userId}) RETURNING id,name,key_prefix AS "keyPrefix",last_four AS "lastFour",scopes,status,expires_at AS "expiresAt",created_at AS "createdAt"`;
   if(!k)throw new Error("API key insert returned no row.");
   for(const id of ids)await tx`INSERT INTO api_key_businesses(workspace_id,api_key_id,business_id) VALUES(${a.workspaceId},${k.id},${id})`;
   await tx`INSERT INTO audit_events(business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES(${businessId},${req.auth!.userId},'API_KEY_CREATED','API_KEY',${k.id},${JSON.stringify({name:k.name,scopes:k.scopes,allowedBusinessIds:ids})}::jsonb)`;
   return k;
  });
  return reply.status(201).send({data:{apiKey:created,secret,warning:"Copy this secret now. It cannot be retrieved again."}});
 });
 app.post("/businesses/:businessId/api-keys/:keyId/revoke",{preHandler:[auth]},async req=>{
  if(!req.auth)throw new UnauthorizedError();const {businessId,keyId}=keyParams.parse(req.params);const a=await access(db(),businessId,req.auth.userId);if(!a?.canManage)throw new UnauthorizedError("Business access denied.");
  const rows=await db().sql`UPDATE api_keys k SET status='REVOKED',revoked_at=now(),revoked_by=${req.auth.userId},updated_at=now() WHERE k.id=${keyId} AND k.workspace_id=${a.workspaceId} AND EXISTS(SELECT 1 FROM api_key_businesses kb WHERE kb.api_key_id=k.id AND kb.business_id=${businessId}) RETURNING k.id`;
  if(!rows.length)throw new ValidationError("API key not found for this business.");
  await db().sql`INSERT INTO audit_events(business_id,actor_user_id,action,entity_type,entity_id,after_data) VALUES(${businessId},${req.auth.userId},'API_KEY_REVOKED','API_KEY',${keyId},'{}'::jsonb)`;
  return {data:{revoked:true}};
 });
};
export const publicApiRoutes:FastifyPluginAsync=async app=>{
 const getDb=()=>{if(!app.db)throw new ServiceUnavailableError("Database connection is not configured.");return app.db as DatabaseClient;};
 const limiter=createPostgresRateLimiter({getDb,namespace:"public_api",limit:app.config.PUBLIC_API_RATE_LIMIT_PER_MINUTE,windowMs:60000});
 async function authorize(req:FastifyRequest,businessId:string,scope:PublicApiScope){
  const h=req.headers.authorization;const m=typeof h==="string"?/^Bearer (uj_live_[A-Za-z0-9_-]{40,})$/.exec(h):null;if(!m)throw new UnauthorizedError("A valid API key is required.");
  const [k]=await getDb().sql`SELECT id,workspace_id AS "workspaceId",scopes FROM api_keys WHERE secret_hash=${hash(m[1]!)} AND status='ACTIVE' AND (expires_at IS NULL OR expires_at>now()) LIMIT 1`;
  if(!k)throw new UnauthorizedError("A valid API key is required.");if(!(k.scopes as string[]).includes(scope))throw new UnauthorizedError("The API key does not include the required scope.");
  const [allow]=await getDb().sql`SELECT 1 FROM api_key_businesses WHERE api_key_id=${k.id} AND workspace_id=${k.workspaceId} AND business_id=${businessId} LIMIT 1`;if(!allow)throw new UnauthorizedError("The API key does not have access to this business.");
  const r=await limiter.check(`tenant:${k.workspaceId}:key:${k.id}`);if(!r.allowed)throw new RateLimitedError("Public API rate limit exceeded.");
  void getDb().sql`UPDATE api_keys SET last_used_at=now(),updated_at=now() WHERE id=${k.id}`.catch(()=>undefined);
  const [b]=await getDb().sql`SELECT id FROM businesses WHERE id=${businessId} AND workspace_id=${k.workspaceId} AND is_active=true LIMIT 1`;if(!b)throw new UnauthorizedError("A valid API key is required.");
  return k;
 }
 app.get("/businesses/:businessId",async req=>{const {businessId}=businessParams.parse(req.params);const k=await authorize(req,businessId,"businesses:read");const [business]=await getDb().sql`SELECT id,name,registration_number AS "registrationNumber",currency,timezone FROM businesses WHERE id=${businessId} AND workspace_id=${k.workspaceId}`;return {data:{business}};});
 app.get("/businesses/:businessId/customers",async req=>{const {businessId}=businessParams.parse(req.params);await authorize(req,businessId,"customers:read");const q=pageQuery.parse(req.query);const rows=await getDb().sql`SELECT id,name,external_reference AS "externalReference",created_at AS "createdAt" FROM customers WHERE business_id=${businessId} AND archived_at IS NULL ORDER BY lower(name),id LIMIT ${q.pageSize} OFFSET ${(q.page-1)*q.pageSize}`;return {data:{customers:rows,page:q.page,pageSize:q.pageSize}};});
 app.get("/businesses/:businessId/invoices",async req=>{const {businessId}=businessParams.parse(req.params);await authorize(req,businessId,"invoices:read");const q=pageQuery.parse(req.query);const rows=await getDb().sql`SELECT i.id,i.invoice_number AS "invoiceNumber",i.customer_id AS "customerId",COALESCE(c.name,i.customer_name) AS "customerName",i.amount_due_minor::text AS "amountDueMinor",i.currency,i.issue_date::text AS "issueDate",i.due_date::text AS "dueDate",i.payment_reference AS "paymentReference",i.description,i.status,COALESCE(p.paid_minor,0)::text AS "paidMinor",GREATEST(i.amount_due_minor-COALESCE(p.paid_minor,0),0)::text AS "outstandingMinor" FROM invoices i LEFT JOIN customers c ON c.business_id=i.business_id AND c.id=i.customer_id LEFT JOIN LATERAL(SELECT COALESCE(SUM(GREATEST(a.amount_minor-COALESCE(r.reversed_minor,0),0)),0) AS paid_minor FROM allocations a LEFT JOIN LATERAL(SELECT COALESCE(SUM(ar.amount_minor),0) AS reversed_minor FROM allocation_reversals ar WHERE ar.business_id=a.business_id AND ar.allocation_id=a.id) r ON true WHERE a.business_id=i.business_id AND a.invoice_id=i.id) p ON true WHERE i.business_id=${businessId} ORDER BY i.issue_date DESC,i.invoice_number,i.id LIMIT ${q.pageSize} OFFSET ${(q.page-1)*q.pageSize}`;return {data:{invoices:rows,page:q.page,pageSize:q.pageSize}};});
 app.get("/businesses/:businessId/transactions",async req=>{const {businessId}=businessParams.parse(req.params);await authorize(req,businessId,"transactions:read");const q=pageQuery.parse(req.query);const rows=await getDb().sql`SELECT id,receipt_code AS "receiptCode",transaction_type AS "transactionType",direction,amount_minor::text AS "amountMinor",currency,payer_name AS "payerName",account_reference AS "accountReference",transaction_at AS "transactionAt" FROM transactions WHERE business_id=${businessId} ORDER BY transaction_at DESC NULLS LAST,id LIMIT ${q.pageSize} OFFSET ${(q.page-1)*q.pageSize}`;return {data:{transactions:rows,page:q.page,pageSize:q.pageSize}};});
 app.get("/businesses/:businessId/expenses",async req=>{const {businessId}=businessParams.parse(req.params);await authorize(req,businessId,"expenses:read");const q=pageQuery.parse(req.query);const rows=await getDb().sql`SELECT e.id,e.description,e.supplier,e.amount_minor::text AS "amountMinor",e.currency,e.expense_date::text AS "expenseDate",e.due_date::text AS "dueDate",e.status,c.name AS category FROM expenses e LEFT JOIN expense_categories c ON c.business_id=e.business_id AND c.id=e.category_id WHERE e.business_id=${businessId} ORDER BY e.expense_date DESC,e.id LIMIT ${q.pageSize} OFFSET ${(q.page-1)*q.pageSize}`;return {data:{expenses:rows,page:q.page,pageSize:q.pageSize}};});
};