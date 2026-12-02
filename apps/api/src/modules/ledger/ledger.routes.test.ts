import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { loadEnv } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { SESSION_COOKIE_NAME } from "../auth/cookies.js";
import type { LedgerService } from "./ledger.service.js";

const env=loadEnv({NODE_ENV:"test",LOG_LEVEL:"silent"});
const businessId="11111111-1111-4111-8111-111111111111";
async function setup(){
  const service:LedgerService={
    listTransactions:vi.fn(async(_businessId,_userId,filters)=>({items:[],page:filters.page,pageSize:filters.pageSize,total:0})),
    dashboard:vi.fn(async()=>({summary:{businessId,periodLabel:"All time",totalImportedMinor:"0",reversedMinor:"0",matchedMinor:"0",unmatchedMinor:"0",outstandingInvoicesMinor:"0",partialInvoicesCount:0,overpaymentsMinor:"0",openExceptionsCount:0,completionBasisPoints:0},recentTransactions:[],openExceptions:[]})),
  };
  const authService:AuthService={async register(){throw new Error("Not used")},async login(){throw new Error("Not used")},async authenticateSession(token){if(token==="owner")return{userId:"owner",sessionId:"session-owner"};throw new Error("Invalid session")},async logout(){},async getCurrentUser(){throw new Error("Not used")}};
  return{app:await buildApp({env,logger:false,authService,ledgerService:service}),service};
}
describe("ledger routes",()=>{
  it("lists filtered transactions for the selected business",async()=>{
    const{app,service}=await setup();
    try{
      const response=await app.inject({method:"GET",url:`/api/v1/businesses/${businessId}/transactions?search=receipt&status=PARTIALLY_ALLOCATED&page=2&pageSize=10`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`}});
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject({page:2,pageSize:10,total:0,items:[]});
      expect(service.listTransactions).toHaveBeenCalledWith(businessId,"owner",{search:"receipt",status:"PARTIALLY_ALLOCATED",page:2,pageSize:10});
    }finally{await app.close();}
  });
  it("validates date bounds and exact minor-unit amount filters",async()=>{
    const{app,service}=await setup();
    try{
      const response=await app.inject({method:"GET",url:`/api/v1/businesses/${businessId}/transactions?from=2026-11-01&to=2026-11-30&minAmountMinor=12500&maxAmountMinor=500000&page=1&pageSize=25`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`}});
      expect(response.statusCode).toBe(200);
      expect(service.listTransactions).toHaveBeenCalledWith(businessId,"owner",{from:"2026-11-01",to:"2026-11-30",minAmountMinor:"12500",maxAmountMinor:"500000",page:1,pageSize:25});
      const invalid=await app.inject({method:"GET",url:`/api/v1/businesses/${businessId}/transactions?from=2026-11-30&to=2026-11-01`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`}});
      expect(invalid.statusCode).toBe(400);
    }finally{await app.close();}
  });

  it("returns the server-calculated dashboard for an authenticated business member",async()=>{
    const{app,service}=await setup();
    try{
      const response=await app.inject({method:"GET",url:`/api/v1/businesses/${businessId}/dashboard`,headers:{cookie:`${SESSION_COOKIE_NAME}=owner`}});
      expect(response.statusCode).toBe(200);
      expect(response.json().data.summary).toMatchObject({businessId,periodLabel:"All time",completionBasisPoints:0});
      expect(service.dashboard).toHaveBeenCalledWith(businessId,"owner");
    }finally{await app.close();}
  });
  it("rejects unauthenticated ledger requests",async()=>{
    const{app}=await setup();
    try{
      const response=await app.inject({method:"GET",url:`/api/v1/businesses/${businessId}/transactions`});
      expect(response.statusCode).toBe(401);
    }finally{await app.close();}
  });
});
