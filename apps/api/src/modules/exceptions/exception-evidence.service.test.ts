import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ExceptionEvidenceRepository, ExceptionEvidenceSummary, ExceptionEvidenceStorageRecord } from "./exception-evidence.repository.js";
import { createExceptionEvidenceService } from "./exception-evidence.service.js";

const businessId = "11111111-1111-4111-8111-111111111111";
const exceptionId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const pdf = Buffer.from("%PDF-1.7\nexception evidence fixture\n");

describe("exception evidence private storage", () => {
  it("validates signatures, stores privately, serves the correct file and retains voided evidence", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-exception-evidence-"));
    let record: ExceptionEvidenceStorageRecord | null = null;
    const repository: ExceptionEvidenceRepository = {
      async list() { return record && !record.voidedAt ? [{
        id:record.id,businessId:record.businessId,exceptionId:record.exceptionId,fileName:record.fileName,
        contentType:record.contentType,fileHash:record.fileHash,sizeBytes:record.sizeBytes,uploadedBy:record.uploadedBy,
        createdAt:record.createdAt,voidedAt:null,voidedBy:null,voidReason:null,
      }] : []; },
      async add(input) {
        record = {
          id:"44444444-4444-4444-8444-444444444444",businessId:input.businessId,exceptionId:input.exceptionId,
          storageKey:input.storageKey,fileName:input.fileName,contentType:input.contentType,fileHash:input.fileHash,
          sizeBytes:input.sizeBytes,uploadedBy:input.userId,createdAt:new Date(),voidedAt:null,voidedBy:null,voidReason:null,
        };
        return record;
      },
      async findFile() { return record && !record.voidedAt ? record : null; },
      async voidFile(input) {
        if (!record || record.id !== input.fileId) return null;
        record = { ...record,voidedAt:new Date(),voidedBy:input.userId,voidReason:input.reason };
        return record;
      },
    };
    const service = createExceptionEvidenceService(repository,{uploadDirectory:directory,maxFileSizeBytes:1_000_000});
    try {
      const uploaded = await service.upload({businessId,exceptionId,userId,filename:"bank-proof.pdf",mimetype:"application/pdf",buffer:pdf});
      expect(uploaded).toMatchObject({businessId,exceptionId,fileName:"bank-proof.pdf",contentType:"application/pdf",sizeBytes:pdf.length});
      const rootStat = await stat(join(directory,"exception-evidence"));
      expect(rootStat.mode & 0o777).toBe(0o700);
      const storageKeys = await readdir(join(directory,"exception-evidence"));
      expect(storageKeys).toHaveLength(1);
      const stored = await stat(join(directory,"exception-evidence",storageKeys[0]!));
      expect(stored.mode & 0o777).toBe(0o600);

      const download = await service.getFile(businessId,exceptionId,uploaded.id,userId);
      expect(download.buffer.equals(pdf)).toBe(true);
      expect(download.fileName).toBe("bank-proof.pdf");
      expect(await service.list(businessId,exceptionId,userId)).toHaveLength(1);

      const voided = await service.voidFile({businessId,exceptionId,fileId:uploaded.id,userId,reason:"Wrong statement period; retain original for audit."});
      expect(voided).toMatchObject({voidedBy:userId,voidReason:"Wrong statement period; retain original for audit."});
      expect(await service.list(businessId,exceptionId,userId)).toHaveLength(0);
      expect((await readdir(join(directory,"exception-evidence")))).toHaveLength(1);
      await expect(service.getFile(businessId,exceptionId,uploaded.id,userId)).rejects.toThrow("Exception evidence not found");
    } finally {
      await rm(directory,{recursive:true,force:true});
    }
  });

  it("rejects forged file signatures, mismatched extension and invalid filenames", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ujumu-exception-evidence-invalid-"));
    const repository = {
      async list(){return [];},async add(){throw new Error("must not persist invalid evidence");},
      async findFile(){return null;},async voidFile(){return null;},
    } as unknown as ExceptionEvidenceRepository;
    const service = createExceptionEvidenceService(repository,{uploadDirectory:directory,maxFileSizeBytes:1_000_000});
    try {
      await expect(service.upload({businessId,exceptionId,userId,filename:"proof.pdf",mimetype:"application/pdf",buffer:Buffer.from("not a PDF")}))
        .rejects.toThrow("valid file signature");
      await expect(service.upload({businessId,exceptionId,userId,filename:"proof.png",mimetype:"application/pdf",buffer:pdf}))
        .rejects.toThrow("extension does not match");
      await expect(service.upload({businessId,exceptionId,userId,filename:"../proof.pdf",mimetype:"application/pdf",buffer:pdf}))
        .rejects.toThrow("filename is not safe");
    } finally { await rm(directory,{recursive:true,force:true}); }
  });
});
