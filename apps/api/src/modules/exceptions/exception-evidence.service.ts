import { createHash, randomUUID } from "node:crypto";
import { createPrivateFileStorage } from "../../lib/private-file-storage.js";
import { ConflictError, NotFoundError, PayloadTooLargeError, ValidationError } from "@ujumu/shared";
import { detectDocumentContentType, extensionMatches } from "../document-requests/document-requests.domain.js";
import type { ExceptionEvidenceRepository, ExceptionEvidenceSummary } from "./exception-evidence.repository.js";

export const EXCEPTION_EVIDENCE_MAX_BYTES = 25 * 1_024 * 1_024;

export interface ExceptionEvidenceService {
  list(businessId:string,exceptionId:string,userId:string):Promise<ExceptionEvidenceSummary[]>;
  upload(input:{businessId:string;exceptionId:string;userId:string;filename:string;mimetype:string;buffer:Buffer}):Promise<ExceptionEvidenceSummary>;
  getFile(businessId:string,exceptionId:string,fileId:string,userId:string):Promise<{buffer:Buffer;fileName:string;contentType:string;sizeBytes:number}>;
  voidFile(input:{businessId:string;exceptionId:string;fileId:string;userId:string;reason:string}):Promise<ExceptionEvidenceSummary>;
}
export function createExceptionEvidenceService(repository:ExceptionEvidenceRepository,config:{uploadDirectory:string;maxFileSizeBytes:number}):ExceptionEvidenceService {
  const storage = createPrivateFileStorage({
    rootDirectory: config.uploadDirectory,
    namespace: "exception-evidence",
  });
  const maxFileSizeBytes = Math.max(1,Math.min(config.maxFileSizeBytes,EXCEPTION_EVIDENCE_MAX_BYTES));
  function safeFilename(filename:string) {
    const normalized=filename.normalize("NFC");
    if (!normalized || normalized.length>255 || normalized.includes("\\") || normalized.includes("/") || normalized.includes("..") || normalized.includes("\0")) {
      throw new ValidationError("The evidence filename is not safe.");
    }
    const result=normalized.replace(/[\u0000-\u001f\u007f]/g,"").trim();
    if (!result) throw new ValidationError("The evidence filename is not safe.");
    return result;
  }

  return {
    async list(businessId,exceptionId,userId) {
      const result=await repository.list(businessId,exceptionId,userId);
      if (!result) throw new NotFoundError("Exception not found or access denied.");
      return result;
    },
    async upload(input) {
      if (!input.buffer.byteLength) throw new ValidationError("The evidence file is empty.");
      if (input.buffer.byteLength>maxFileSizeBytes) throw new PayloadTooLargeError(`Evidence files must be ${Math.floor(maxFileSizeBytes/1_048_576)} MB or smaller.`);
      const fileName=safeFilename(input.filename);
      const detected=detectDocumentContentType(input.buffer);
      if (!detected) throw new ValidationError("Upload a PDF, JPEG, PNG, WebP, CSV, XLSX or XLS file with a valid file signature.");
      if (!extensionMatches(detected.extension,fileName)) throw new ValidationError("The file extension does not match the actual file contents.");
      const declared=input.mimetype.trim().toLowerCase();
      if (declared!==detected.contentType && declared!=="application/octet-stream") throw new ValidationError("The declared content type does not match the actual file contents.");
      const storageKey=`${randomUUID()}.${detected.extension}`;
      const fileHash=createHash("sha256").update(input.buffer).digest("hex");
      await storage.write(storageKey,input.buffer);
      try {
        const record=await repository.add({
          businessId:input.businessId,exceptionId:input.exceptionId,userId:input.userId,storageKey,
          fileName,contentType:detected.contentType,fileHash,sizeBytes:input.buffer.byteLength,
        });
        if (!record) {
          await storage.delete(storageKey).catch(()=>undefined);
          throw new NotFoundError("Exception not found or you do not have permission to add evidence.");
        }
        return record;
      } catch(error) {
        await storage.delete(storageKey).catch(()=>undefined);
        throw error;
      }
    },
    async getFile(businessId,exceptionId,fileId,userId) {
      const record=await repository.findFile(businessId,exceptionId,fileId,userId);
      if (!record) throw new NotFoundError("Exception evidence not found or access denied.");
      let buffer:Buffer;
      try { buffer=await storage.read(record.storageKey); }
      catch { throw new NotFoundError("The stored exception evidence file is unavailable."); }
      return {buffer,fileName:record.fileName,contentType:record.contentType,sizeBytes:record.sizeBytes};
    },
    async voidFile(input) {
      const record=await repository.voidFile(input);
      if (!record) throw new ConflictError("Evidence not found, already voided, or you do not have permission to void it.");
      return record;
    },
  };
}
