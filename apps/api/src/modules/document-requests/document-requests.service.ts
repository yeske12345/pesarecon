import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { extname, isAbsolute, join, resolve, sep } from "node:path";
import type { DocumentAllowedContentType, DocumentCategory } from "@ujumu/shared";
import {
  ConflictError,
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  ValidationError,
} from "@ujumu/shared";
import {
  detectDocumentContentType,
  extensionMatches,
  generateDocumentToken,
  hashDocumentToken,
  isRealDateOnly,
  isValidPeriod,
  type DetectedDocumentType,
} from "./document-requests.domain.js";

export const DOCUMENT_REQUEST_FILE_MAX_BYTES = 25 * 1_024 * 1_024;

const ALLOWED_TYPES = new Set<DocumentAllowedContentType>([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
]);

export interface DocumentRequestFileSummary {
  id: string;
  businessId: string;
  documentRequestId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadSource: "PORTAL" | "STAFF";
  createdAt: Date;
}

export interface DocumentRequestStorageRecord extends DocumentRequestFileSummary {
  storageKey: string;
}

export interface DocumentRequestEventRecord {
  id: string;
  eventType: string;
  actorUserId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface DocumentRequestRecord {
  id: string;
  businessId: string;
  customerId: string | null;
  customerName: string | null;
  title: string;
  description: string | null;
  documentCategory: DocumentCategory;
  period: string | null;
  dueDate: string | null;
  allowedContentTypes: DocumentAllowedContentType[];
  maxFileSizeBytes: number;
  maxUploads: number;
  status: "ACTIVE" | "REVOKED" | "EXPIRED";
  expiresAt: Date;
  revokedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  uploadCount: number;
  lastUploadAt: Date | null;
}

export interface DocumentRequestDetail extends DocumentRequestRecord {
  files: DocumentRequestFileSummary[];
  events: DocumentRequestEventRecord[];
}

export interface PublicDocumentRequestRecord {
  title: string;
  description: string | null;
  documentCategory: DocumentCategory;
  period: string | null;
  dueDate: string | null;
  allowedContentTypes: DocumentAllowedContentType[];
  maxFileSizeBytes: number;
  maxUploads: number;
  uploadCount: number;
  expiresAt: Date;
  businessName: string;
  customerName: string | null;
  files: Array<{ fileName: string; contentType: string; sizeBytes: number; createdAt: Date }>;
}

export interface DocumentRequestFilters {
  status?: "ACTIVE" | "REVOKED" | "EXPIRED";
  customerId?: string;
  search?: string;
  page: number;
  pageSize: number;
}

export interface DocumentRequestListResult {
  items: DocumentRequestRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateDocumentRequestInput {
  businessId: string;
  userId: string;
  customerId?: string | null;
  title: string;
  description?: string | null;
  documentCategory: DocumentCategory;
  period?: string | null;
  dueDate?: string | null;
  allowedContentTypes: DocumentAllowedContentType[];
  maxFileSizeBytes: number;
  maxUploads: number;
  expiresAt?: string;
}

export interface AddDocumentFileInput {
  businessId?: string;
  documentRequestId?: string;
  tokenHash?: string;
  userId?: string | null;
  fileName: string;
  contentType: string;
  detected: DetectedDocumentType;
  storageKey: string;
  fileHash: string;
  sizeBytes: number;
  uploadSource: "PORTAL" | "STAFF";
}

export type PublicUploadResult =
  | { status: "OK"; file: DocumentRequestFileSummary }
  | { status: "INACTIVE" | "LIMIT" };

export interface DocumentRequestsRepository {
  create(input: Omit<CreateDocumentRequestInput, "expiresAt"> & { tokenHash: string; expiresAt: Date }): Promise<DocumentRequestRecord | null>;
  list(businessId: string, userId: string, filters: DocumentRequestFilters): Promise<DocumentRequestListResult | null>;
  find(businessId: string, documentRequestId: string, userId: string): Promise<DocumentRequestDetail | null>;
  revoke(businessId: string, documentRequestId: string, userId: string): Promise<DocumentRequestRecord | null>;
  rotateToken(businessId: string, documentRequestId: string, userId: string, tokenHash: string, expiresAt: Date): Promise<DocumentRequestRecord | null>;
  findPublicByHash(tokenHash: string, now: Date): Promise<PublicDocumentRequestRecord | null>;
  addFile(input: AddDocumentFileInput & { tokenHash?: string }): Promise<PublicUploadResult | null>;
  findFile(businessId: string, documentRequestId: string, fileId: string, userId: string): Promise<DocumentRequestStorageRecord | null>;
  listFiles(businessId: string, documentRequestId: string, userId: string): Promise<DocumentRequestFileSummary[] | null>;
}

export interface DocumentRequestFileDownload {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface DocumentRequestsService {
  createRequest(input: CreateDocumentRequestInput): Promise<{ request: DocumentRequestRecord; token: string }>;
  listRequests(businessId: string, userId: string, filters: DocumentRequestFilters): Promise<DocumentRequestListResult>;
  getRequest(businessId: string, documentRequestId: string, userId: string): Promise<DocumentRequestDetail>;
  revokeRequest(businessId: string, documentRequestId: string, userId: string): Promise<DocumentRequestRecord>;
  rotateRequestToken(businessId: string, documentRequestId: string, userId: string): Promise<{ request: DocumentRequestRecord; token: string }>;
  getPublicRequest(token: string): Promise<PublicDocumentRequestRecord | null>;
  uploadPublicFile(token: string, input: { filename: string; mimetype: string; buffer: Buffer }): Promise<{ file: DocumentRequestFileSummary }>;
  getFile(businessId: string, documentRequestId: string, fileId: string, userId: string): Promise<DocumentRequestFileDownload>;
}

export interface DocumentRequestsServiceConfig {
  uploadDirectory: string;
  maxFileSizeBytes: number;
  portalBaseUrl: string;
}

function normalizeDescription(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function sanitizeDisplayFilename(filename: string): string {
  const normalized = filename.normalize("NFC");
  if (
    !normalized ||
    normalized.length > 255 ||
    normalized.includes("\u0000") ||
    normalized.includes("/") ||
    normalized.includes("\\") ||
    normalized.includes("..")
  ) {
    throw new ValidationError("The document filename is not safe.");
  }
  const cleaned = normalized.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 255);
  if (!cleaned) throw new ValidationError("The document filename is not safe.");
  return cleaned;
}

function declaredTypeMatches(detected: string, declared: string): boolean {
  const value = declared.trim().toLowerCase();
  return value === detected || value === "application/octet-stream";
}

async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const details = await lstat(directory);
  if (!details.isDirectory() || details.isSymbolicLink()) {
    throw new ServiceUnavailableError("The private document storage directory is not safe.");
  }
  await chmod(directory, 0o700);
}

function requireDate(value: string, label: string): string {
  if (!isRealDateOnly(value)) throw new ValidationError(`${label} must be a real date in YYYY-MM-DD format.`);
  return value;
}

export function createDocumentRequestsService(
  repository: DocumentRequestsRepository,
  config: DocumentRequestsServiceConfig
): DocumentRequestsService {
  const uploadRoot = isAbsolute(config.uploadDirectory)
    ? config.uploadDirectory
    : resolve(process.cwd(), config.uploadDirectory);
  const documentDirectory = join(uploadRoot, "document-requests");
  const maxFileSizeBytes = Math.min(config.maxFileSizeBytes, DOCUMENT_REQUEST_FILE_MAX_BYTES);

  function storagePath(storageKey: string): string {
    if (!/^[0-9a-f-]{36}\.(pdf|jpg|png|webp|csv|xlsx|xls)$/i.test(storageKey)) {
      throw new ServiceUnavailableError("The stored document reference is invalid.");
    }
    const path = resolve(documentDirectory, storageKey);
    if (!path.startsWith(`${documentDirectory}${sep}`)) {
      throw new ServiceUnavailableError("The stored document reference is invalid.");
    }
    return path;
  }

  function validateUpload(input: { filename: string; mimetype: string; buffer: Buffer }) {
    if (!input.buffer.byteLength) throw new ValidationError("The uploaded file is empty.");
    if (input.buffer.byteLength > maxFileSizeBytes) {
      throw new PayloadTooLargeError(
        `A document must be ${Math.floor(maxFileSizeBytes / 1_048_576)} MB or smaller.`
      );
    }
    const fileName = sanitizeDisplayFilename(input.filename);
    const detected = detectDocumentContentType(input.buffer);
    if (!detected) {
      throw new ValidationError(
        "Upload a PDF, JPEG, PNG, WebP, CSV, XLSX or XLS file with a valid file signature."
      );
    }
    if (!extensionMatches(detected.extension, fileName)) {
      throw new ValidationError("The file extension does not match the actual file contents.");
    }
    if (!declaredTypeMatches(detected.contentType, input.mimetype)) {
      throw new ValidationError("The declared content type does not match the actual file contents.");
    }
    return { fileName, detected };
  }

  async function persistFile(input: {
    businessId?: string;
    documentRequestId?: string;
    userId?: string | null;
    fileName: string;
    detected: DetectedDocumentType;
    buffer: Buffer;
    uploadSource: "PORTAL" | "STAFF";
    tokenHash?: string;
  }): Promise<PublicUploadResult | null> {
    await ensurePrivateDirectory(documentDirectory);
    const storageKey = `${randomUUID()}.${input.detected.extension}`;
    const path = storagePath(storageKey);
    const fileHash = createHash("sha256").update(input.buffer).digest("hex");
    await writeFile(path, input.buffer, { flag: "wx", mode: 0o600 });

    let result: PublicUploadResult | null;
    try {
      result = await repository.addFile({
        ...(input.businessId ? { businessId: input.businessId } : {}),
        ...(input.documentRequestId ? { documentRequestId: input.documentRequestId } : {}),
        userId: input.userId ?? null,
        fileName: input.fileName,
        contentType: input.detected.contentType,
        detected: input.detected,
        storageKey,
        fileHash,
        sizeBytes: input.buffer.byteLength,
        uploadSource: input.uploadSource,
        ...(input.tokenHash ? { tokenHash: input.tokenHash } : {}),
      });
    } catch (error) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
    if (!result || result.status !== "OK") {
      await unlink(path).catch(() => undefined);
    }
    return result;
  }

  return {
    async createRequest(input) {
      const title = input.title.trim();
      if (!title) throw new ValidationError("Enter a request title.");
      if (title.length > 200) throw new ValidationError("The request title is too long.");
      const description = normalizeDescription(input.description);
      if (description && description.length > 2_000) {
        throw new ValidationError("The request description is too long.");
      }
      if (!input.allowedContentTypes.length) {
        throw new ValidationError("Select at least one permitted file type.");
      }
      const allowedContentTypes = [...new Set(input.allowedContentTypes)];
      for (const contentType of allowedContentTypes) {
        if (!ALLOWED_TYPES.has(contentType)) {
          throw new ValidationError(`Unsupported permitted file type: ${contentType}.`);
        }
      }
      if (!Number.isInteger(input.maxFileSizeBytes) || input.maxFileSizeBytes <= 0) {
        throw new ValidationError("Maximum file size must be a positive integer.");
      }
      if (input.maxFileSizeBytes > maxFileSizeBytes) {
        throw new ValidationError(`Maximum file size cannot exceed ${Math.floor(maxFileSizeBytes / 1_048_576)} MB.`);
      }
      if (!Number.isInteger(input.maxUploads) || input.maxUploads < 1 || input.maxUploads > 50) {
        throw new ValidationError("Maximum uploads must be between 1 and 50.");
      }
      const period = input.period?.trim() || null;
      if (period && !isValidPeriod(period)) {
        throw new ValidationError("Period must be a real month in YYYY-MM format.");
      }
      const dueDate = input.dueDate ? requireDate(input.dueDate, "Due date") : null;
      const now = new Date();
      const expiresAt = input.expiresAt ? new Date(input.expiresAt) : new Date(now.getTime() + 30 * 86_400_000);
      if (Number.isNaN(expiresAt.getTime())) throw new ValidationError("Expiry must be a valid date and time.");
      const minimum = now.getTime() + 60 * 60 * 1_000;
      const maximum = now.getTime() + 180 * 86_400_000;
      if (expiresAt.getTime() < minimum || expiresAt.getTime() > maximum) {
        throw new ValidationError("Expiry must be between one hour and 180 days from now.");
      }

      const token = generateDocumentToken();
      const created = await repository.create({
        ...input,
        title,
        description,
        period,
        dueDate,
        allowedContentTypes,
        customerId: input.customerId ?? null,
        expiresAt,
        tokenHash: hashDocumentToken(token),
      });
      if (!created) {
        throw new NotFoundError(
          "Business or customer not found, or you do not have permission to create document requests."
        );
      }
      return { request: created, token };
    },

    async listRequests(businessId, userId, filters) {
      const result = await repository.list(businessId, userId, filters);
      if (!result) throw new NotFoundError("Business not found or access denied.");
      return result;
    },

    async getRequest(businessId, documentRequestId, userId) {
      const record = await repository.find(businessId, documentRequestId, userId);
      if (!record) throw new NotFoundError("Document request not found or access denied.");
      return record;
    },

    async revokeRequest(businessId, documentRequestId, userId) {
      const record = await repository.revoke(businessId, documentRequestId, userId);
      if (!record) {
        throw new ConflictError("Document request cannot be revoked because it is not active or you lack permission.");
      }
      return record;
    },

    async rotateRequestToken(businessId, documentRequestId, userId) {
      const token = generateDocumentToken();
      const expiresAt = new Date(Date.now() + 30 * 86_400_000);
      const record = await repository.rotateToken(
        businessId,
        documentRequestId,
        userId,
        hashDocumentToken(token),
        expiresAt
      );
      if (!record) {
        throw new ConflictError("A new link cannot be issued for this request because it is not active or you lack permission.");
      }
      return { request: record, token };
    },

    async getPublicRequest(token) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
      const hash = hashDocumentToken(token);
      const record = await repository.findPublicByHash(hash, new Date());
      if (!record) return null;
      return record;
    },

    async uploadPublicFile(token, input) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        throw new NotFoundError("This document request link is invalid or has expired.");
      }
      const hash = hashDocumentToken(token);
      const request = await repository.findPublicByHash(hash, new Date());
      if (!request) throw new NotFoundError("This document request link is invalid or has expired.");
      if (input.buffer.byteLength > request.maxFileSizeBytes) {
        throw new PayloadTooLargeError(
          "This request accepts files up to " + Math.floor(request.maxFileSizeBytes / 1_048_576) + " MB."
        );
      }
      const { fileName, detected } = validateUpload(input);
      if (!request.allowedContentTypes.includes(detected.contentType)) {
        throw new ValidationError("This file type is not permitted for this request.");
      }
      const result = await persistFile({
        fileName,
        detected,
        buffer: input.buffer,
        uploadSource: "PORTAL",
        tokenHash: hash,
      });
      // The token-based insert resolves business/request ids inside the
      // repository transaction so the caller cannot supply them.
      if (!result) throw new NotFoundError("This document request link is invalid or has expired.");
      if (result.status === "LIMIT") {
        throw new ConflictError("This request has reached its upload limit.");
      }
      if (result.status !== "OK") {
        throw new NotFoundError("This document request link is invalid or has expired.");
      }
      return { file: result.file };
    },

    async getFile(businessId, documentRequestId, fileId, userId) {
      const record = await repository.findFile(businessId, documentRequestId, fileId, userId);
      if (!record) throw new NotFoundError("Document not found or access denied.");
      let buffer: Buffer;
      try {
        buffer = await readFile(storagePath(record.storageKey));
      } catch {
        throw new NotFoundError("The stored document file is not available.");
      }
      return {
        buffer,
        fileName: record.fileName,
        contentType: record.contentType,
        sizeBytes: record.sizeBytes,
      };
    },
  };
}
