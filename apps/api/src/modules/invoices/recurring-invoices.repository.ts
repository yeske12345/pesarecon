import { ConflictError } from "@ujumu/shared";
import type { DatabaseClient } from "@ujumu/database";
import type { RecurringInvoiceCadence } from "@ujumu/shared";
import { addInvoiceDays, advanceInvoiceOccurrence, isRealInvoiceDate } from "./recurring-invoices.domain.js";

export interface RecurringInvoiceTemplateRecord {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  description: string;
  amountMinor: string;
  cadence: RecurringInvoiceCadence;
  nextOccurrenceDate: string;
  anchorDay: number;
  dueDays: number;
  invoiceNumberPrefix: string;
  paymentReference: string | null;
  endDate: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export interface RecurringInvoiceTemplateInput {
  businessId: string;
  userId: string;
  customerId: string;
  description: string;
  amountMinor: string;
  cadence: RecurringInvoiceCadence;
  nextOccurrenceDate: string;
  dueDays: number;
  invoiceNumberPrefix: string;
  paymentReference?: string | null;
  endDate?: string | null;
}
export interface RecurringInvoiceTemplateUpdate {
  businessId: string;
  templateId: string;
  userId: string;
  changes: Partial<Omit<RecurringInvoiceTemplateInput, "businessId" | "userId">> & { isActive?: boolean };
}
export interface RecurringInvoiceDraft {
  id: string;
  invoiceNumber: string;
  status: "DRAFT" | "OPEN";
  occurrenceDate: string;
}
export interface GenerateRecurringInvoiceInput {
  businessId: string;
  templateId: string;
  userId: string;
  occurrenceDate: string;
  asOfDate?: string;
}
export interface GenerateRecurringInvoiceResult {
  generated: boolean;
  occurrenceDate: string;
  nextOccurrenceDate: string;
  template: RecurringInvoiceTemplateRecord;
  invoice: RecurringInvoiceDraft | null;
}
interface TemplateRow extends Omit<RecurringInvoiceTemplateRecord, "createdAt" | "updatedAt"> {
  createdAt: Date | string;
  updatedAt: Date | string;
  customerActive?: boolean;
  customerPhone?: string | null;
  customerEmail?: string | null;
  businessTimezone?: string;
}
interface Executor { unsafe<T extends readonly unknown[] = Record<string, unknown>[]>(query: string, parameters?: readonly unknown[]): Promise<T>; }

const TEMPLATE_COLUMNS = `
  t.id,t.business_id AS "businessId",t.customer_id AS "customerId",c.name AS "customerName",
  t.description,t.amount_minor::text AS "amountMinor",t.cadence,
  t.next_occurrence_date::text AS "nextOccurrenceDate",t.anchor_day AS "anchorDay",
  t.due_days AS "dueDays",t.invoice_number_prefix AS "invoiceNumberPrefix",
  t.payment_reference AS "paymentReference",t.end_date::text AS "endDate",t.is_active AS "isActive",
  t.created_at AS "createdAt",t.updated_at AS "updatedAt"
`;

function mapTemplate(row: TemplateRow): RecurringInvoiceTemplateRecord {
  return {
    ...row,
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt : new Date(row.updatedAt),
  };
}

function localDateInTimezone(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

async function hasBusinessAccess(executor: Executor, businessId: string, userId: string, write: boolean): Promise<boolean> {
  const rows = await executor.unsafe<{ id: string }[]>(
    `SELECT b.id FROM businesses b
     INNER JOIN workspace_memberships wm ON wm.workspace_id=b.workspace_id AND wm.user_id=$2
     LEFT JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$2
     WHERE b.id=$1 AND b.is_active=true
       AND (wm.role IN ('OWNER','ADMIN') OR ${write ? "bm.role IN ('BUSINESS_ADMIN','ACCOUNTANT')" : "bm.user_id IS NOT NULL"})
     LIMIT 1`,
    [businessId, userId]
  );
  return Boolean(rows[0]);
}

async function loadTemplate(executor: Executor, businessId: string, templateId: string): Promise<RecurringInvoiceTemplateRecord | null> {
  const rows = await executor.unsafe<TemplateRow[]>(
    `SELECT ${TEMPLATE_COLUMNS}
     FROM recurring_invoice_templates t
     INNER JOIN customers c ON c.business_id=t.business_id AND c.id=t.customer_id
     WHERE t.business_id=$1 AND t.id=$2 LIMIT 1`,
    [businessId, templateId]
  );
  return rows[0] ? mapTemplate(rows[0]) : null;
}

export function createPostgresRecurringInvoicesRepository(database: DatabaseClient) {
  const { sql } = database;

  return {
    async listForBusiness(businessId: string, userId: string): Promise<RecurringInvoiceTemplateRecord[] | null> {
      if (!await hasBusinessAccess(sql, businessId, userId, false)) return null;
      const rows = await sql.unsafe<TemplateRow[]>(
        `SELECT ${TEMPLATE_COLUMNS} FROM recurring_invoice_templates t
         INNER JOIN customers c ON c.business_id=t.business_id AND c.id=t.customer_id
         WHERE t.business_id=$1 ORDER BY t.is_active DESC,t.next_occurrence_date,t.created_at,t.id`,
        [businessId]
      );
      return rows.map(mapTemplate);
    },

    async createTemplate(input: RecurringInvoiceTemplateInput): Promise<RecurringInvoiceTemplateRecord | null> {
      if (!isRealInvoiceDate(input.nextOccurrenceDate) || (input.endDate && !isRealInvoiceDate(input.endDate))) {
        throw new ConflictError("The recurring invoice dates must be valid calendar dates.");
      }
      if (input.endDate && input.endDate < input.nextOccurrenceDate) throw new ConflictError("The end date cannot be before the next occurrence date.");
      return sql.begin(async (tx) => {
        if (!await hasBusinessAccess(tx, input.businessId, input.userId, true)) return null;
        const inserted = await tx.unsafe<{ id: string }[]>(
          `INSERT INTO recurring_invoice_templates
            (business_id,customer_id,description,amount_minor,currency,cadence,next_occurrence_date,anchor_day,
             due_days,invoice_number_prefix,payment_reference,end_date,is_active,created_by,updated_by)
           SELECT $1,c.id,$3,$4::bigint,'KES',$5,$6::date,extract(day from $6::date)::smallint,
             $7,$8,$9,$10::date,true,$2,$2
           FROM customers c
           WHERE c.business_id=$1 AND c.id=$11 AND c.archived_at IS NULL
           RETURNING id`,
          [input.businessId,input.userId,input.description,input.amountMinor,input.cadence,input.nextOccurrenceDate,
            input.dueDays,input.invoiceNumberPrefix,input.paymentReference ?? null,input.endDate ?? null,input.customerId]
        );
        if (!inserted[0]) return null;
        await tx.unsafe(
          `INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data)
           VALUES ($1,$2,'RECURRING_INVOICE_TEMPLATE_CREATED','RECURRING_INVOICE_TEMPLATE',$3,$4::jsonb)`,
          [input.businessId,input.userId,inserted[0].id,JSON.stringify({
            customerId: input.customerId, description: input.description, amountMinor: input.amountMinor,
            cadence: input.cadence, nextOccurrenceDate: input.nextOccurrenceDate, dueDays: input.dueDays,
            invoiceNumberPrefix: input.invoiceNumberPrefix, paymentReference: input.paymentReference ?? null,
            endDate: input.endDate ?? null,
          })]
        );
        return loadTemplate(tx, input.businessId, inserted[0].id);
      });
    },

    async updateTemplate(input: RecurringInvoiceTemplateUpdate): Promise<RecurringInvoiceTemplateRecord | null> {
      return sql.begin(async (tx) => {
        if (!await hasBusinessAccess(tx, input.businessId, input.userId, true)) return null;
        const currentRows = await tx.unsafe<TemplateRow[]>(
          `SELECT ${TEMPLATE_COLUMNS} FROM recurring_invoice_templates t
           INNER JOIN customers c ON c.business_id=t.business_id AND c.id=t.customer_id
           WHERE t.business_id=$1 AND t.id=$2 FOR UPDATE OF t`,
          [input.businessId,input.templateId]
        );
        const current = currentRows[0];
        if (!current) return null;
        const changes = input.changes;
        const nextDate = changes.nextOccurrenceDate ?? current.nextOccurrenceDate;
        const endDate = changes.endDate !== undefined ? changes.endDate : current.endDate;
        if (!isRealInvoiceDate(nextDate) || (endDate && !isRealInvoiceDate(endDate))) throw new ConflictError("The recurring invoice dates must be valid calendar dates.");
        if (endDate && endDate < nextDate) throw new ConflictError("The end date cannot be before the next occurrence date.");
        if (changes.customerId) {
          const customer = await tx.unsafe<{ id: string }[]>(
            "SELECT id FROM customers WHERE business_id=$1 AND id=$2 AND archived_at IS NULL",
            [input.businessId,changes.customerId]
          );
          if (!customer[0]) return null;
        }
        await tx.unsafe(
          `UPDATE recurring_invoice_templates SET
             customer_id=COALESCE($3,customer_id),
             description=COALESCE($4,description),
             amount_minor=COALESCE($5::bigint,amount_minor),
             cadence=COALESCE($6,cadence),
             next_occurrence_date=COALESCE($7::date,next_occurrence_date),
             anchor_day=CASE WHEN $7::date IS NULL THEN anchor_day ELSE extract(day from $7::date)::smallint END,
             due_days=COALESCE($8,due_days),
             invoice_number_prefix=COALESCE($9,invoice_number_prefix),
             payment_reference=CASE WHEN $10 THEN $11 ELSE payment_reference END,
             end_date=CASE WHEN $12 THEN $13::date ELSE end_date END,
             is_active=COALESCE($14,is_active),updated_by=$15,updated_at=now()
           WHERE business_id=$1 AND id=$2`,
          [input.businessId,input.templateId,changes.customerId ?? null,changes.description ?? null,
            changes.amountMinor ?? null,changes.cadence ?? null,changes.nextOccurrenceDate ?? null,
            changes.dueDays ?? null,changes.invoiceNumberPrefix ?? null,
            Object.hasOwn(changes,"paymentReference"),changes.paymentReference ?? null,
            Object.hasOwn(changes,"endDate"),endDate,input.changes.isActive ?? null,input.userId]
        );
        await tx.unsafe(
          `INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
           VALUES ($1,$2,'RECURRING_INVOICE_TEMPLATE_UPDATED','RECURRING_INVOICE_TEMPLATE',$3,$4::jsonb,$5::jsonb)`,
          [input.businessId,input.userId,input.templateId,JSON.stringify({
            customerId: current.customerId,description: current.description,amountMinor: current.amountMinor,
            cadence: current.cadence,nextOccurrenceDate: current.nextOccurrenceDate,dueDays: current.dueDays,
            invoiceNumberPrefix: current.invoiceNumberPrefix,paymentReference: current.paymentReference,
            endDate: current.endDate,isActive: current.isActive,
          }),JSON.stringify(changes)]
        );
        return loadTemplate(tx,input.businessId,input.templateId);
      });
    },

    async generateDraft(input: GenerateRecurringInvoiceInput): Promise<GenerateRecurringInvoiceResult | null> {
      if (!isRealInvoiceDate(input.occurrenceDate) || (input.asOfDate && !isRealInvoiceDate(input.asOfDate))) {
        throw new ConflictError("A valid occurrence date is required.");
      }
      return sql.begin(async (tx) => {
        if (!await hasBusinessAccess(tx,input.businessId,input.userId,true)) return null;
        const rows = await tx.unsafe<TemplateRow[]>(
          `SELECT ${TEMPLATE_COLUMNS},c.phone AS "customerPhone",c.email AS "customerEmail",
             c.archived_at IS NULL AS "customerActive",b.timezone AS "businessTimezone"
           FROM recurring_invoice_templates t
           INNER JOIN customers c ON c.business_id=t.business_id AND c.id=t.customer_id
           INNER JOIN businesses b ON b.id=t.business_id
           WHERE t.business_id=$1 AND t.id=$2 FOR UPDATE OF t`,
          [input.businessId,input.templateId]
        );
        const current = rows[0];
        if (!current) return null;
        const template = mapTemplate(current);
        const occurrenceDate = input.occurrenceDate;
        const existingRows = await tx.unsafe<{ id: string; invoiceNumber: string; status: "DRAFT" | "OPEN"; occurrenceDate: string }[]>(
          `SELECT id,invoice_number AS "invoiceNumber",status,occurrence_date::text AS "occurrenceDate"
           FROM invoices WHERE business_id=$1 AND recurring_template_id=$2 AND occurrence_date=$3::date LIMIT 1`,
          [input.businessId,input.templateId,occurrenceDate]
        );
        if (existingRows[0]) {
          return { generated:false,occurrenceDate,nextOccurrenceDate:template.nextOccurrenceDate,template,invoice:existingRows[0] };
        }
        if (occurrenceDate !== template.nextOccurrenceDate) throw new ConflictError("This template changed after it was loaded. Refresh the recurring invoice list.");
        if (!current.customerActive) throw new ConflictError("The selected customer is archived. Update the template before generating another draft.");
        const asOfDate = input.asOfDate ?? localDateInTimezone(current.businessTimezone ?? "Africa/Nairobi");
        if (!template.isActive || occurrenceDate > asOfDate || (template.endDate && occurrenceDate > template.endDate)) {
          return { generated:false,occurrenceDate,nextOccurrenceDate:template.nextOccurrenceDate,template,invoice:null };
        }
        const nextDate = advanceInvoiceOccurrence(occurrenceDate,template.cadence,template.anchorDay);
        const nextActive = template.isActive && (!template.endDate || nextDate <= template.endDate);
        const issueDate = occurrenceDate;
        const dueDate = addInvoiceDays(issueDate,template.dueDays);
        const number = `${template.invoiceNumberPrefix}-${template.id.replaceAll("-","").slice(0,8).toUpperCase()}-${occurrenceDate.replaceAll("-","")}`;
        const paymentReference = template.paymentReference
          ? `${template.paymentReference.slice(0,220)}-${template.id.replaceAll("-","").slice(0,8).toUpperCase()}-${occurrenceDate.replaceAll("-","")}`
          : null;
        const inserted = await tx.unsafe<{ id: string }[]>(
          `INSERT INTO invoices
            (business_id,customer_id,customer_name,customer_phone,customer_email,
             recurring_template_id,occurrence_date,invoice_number,amount_due_minor,currency,
             issue_date,due_date,payment_reference,description,status)
           VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9::bigint,'KES',$7::date,$10::date,$11,$12,'DRAFT')
           ON CONFLICT (business_id,recurring_template_id,occurrence_date)
             WHERE recurring_template_id IS NOT NULL DO NOTHING
           RETURNING id`,
          [input.businessId,template.customerId,template.customerName,current.customerPhone ?? null,
            current.customerEmail ?? null,input.templateId,occurrenceDate,number,template.amountMinor,
            dueDate,paymentReference,template.description]
        );
        if (!inserted[0]) {
          const found = await tx.unsafe<{ id: string; invoiceNumber: string; status: "DRAFT" | "OPEN"; occurrenceDate: string }[]>(
            `SELECT id,invoice_number AS "invoiceNumber",status,occurrence_date::text AS "occurrenceDate"
             FROM invoices WHERE business_id=$1 AND recurring_template_id=$2 AND occurrence_date=$3::date LIMIT 1`,
            [input.businessId,input.templateId,occurrenceDate]
          );
          if (!found[0]) throw new ConflictError("The recurring invoice draft could not be created safely.");
          return { generated:false,occurrenceDate,nextOccurrenceDate:template.nextOccurrenceDate,template,invoice:found[0] };
        }
        await tx.unsafe(
          "UPDATE recurring_invoice_templates SET next_occurrence_date=$3::date,is_active=$4,updated_by=$5,updated_at=now() WHERE business_id=$1 AND id=$2",
          [input.businessId,input.templateId,nextDate,nextActive,input.userId]
        );
        await tx.unsafe(
          `INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data)
           VALUES ($1,$2,'RECURRING_INVOICE_DRAFT_GENERATED','INVOICE',$3,$4::jsonb)`,
          [input.businessId,input.userId,inserted[0].id,JSON.stringify({
            templateId:input.templateId,occurrenceDate,invoiceNumber:number,
            amountMinor:template.amountMinor,nextOccurrenceDate:nextDate,status:"DRAFT",
          })]
        );
        await tx.unsafe(
          `INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,after_data)
           VALUES ($1,$2,'RECURRING_INVOICE_OCCURRENCE_ADVANCED','RECURRING_INVOICE_TEMPLATE',$3,$4::jsonb)`,
          [input.businessId,input.userId,input.templateId,JSON.stringify({ occurrenceDate,nextOccurrenceDate:nextDate,isActive:nextActive })]
        );
        const updatedTemplate = await loadTemplate(tx,input.businessId,input.templateId);
        return {
          generated:true,occurrenceDate,nextOccurrenceDate:nextDate,template:updatedTemplate!,
          invoice:{ id:inserted[0].id,invoiceNumber:number,status:"DRAFT",occurrenceDate },
        };
      });
    },

    async issueDraft(input: { businessId: string; invoiceId: string; userId: string }): Promise<RecurringInvoiceDraft | null> {
      return sql.begin(async (tx) => {
        if (!await hasBusinessAccess(tx,input.businessId,input.userId,true)) return null;
        const rows = await tx.unsafe<{ id: string; invoiceNumber: string; occurrenceDate: string }[]>(
          `UPDATE invoices SET status='OPEN',updated_at=now()
           WHERE business_id=$1 AND id=$2 AND status='DRAFT' AND recurring_template_id IS NOT NULL
           RETURNING id,invoice_number AS "invoiceNumber",occurrence_date::text AS "occurrenceDate"`,
          [input.businessId,input.invoiceId]
        );
        if (!rows[0]) return null;
        await tx.unsafe(
          `INSERT INTO audit_events (business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
           VALUES ($1,$2,'RECURRING_INVOICE_DRAFT_ISSUED','INVOICE',$3,'{"status":"DRAFT"}'::jsonb,'{"status":"OPEN"}'::jsonb)`,
          [input.businessId,input.userId,input.invoiceId]
        );
        return { ...rows[0],status:"OPEN" };
      });
    },
  };
}

export type RecurringInvoicesRepository = ReturnType<typeof createPostgresRecurringInvoicesRepository>;
