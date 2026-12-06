import type { DatabaseClient } from "@ujumu/database";

export const DEFAULT_REPORT_ACCENT_COLOR = "#123D4A";

export interface ReportBrandingView {
  workspaceId: string;
  practiceName: string;
  accentColor: string;
  footerNote: string | null;
  isDefault: boolean;
  updatedAt: string | null;
}

export interface UpdateReportBrandingInput {
  workspaceId: string;
  userId: string;
  practiceName: string;
  accentColor: string;
  footerNote: string | null;
}

export interface ReportBrandingRepository {
  get(workspaceId: string, userId: string): Promise<ReportBrandingView | null>;
  update(input: UpdateReportBrandingInput): Promise<ReportBrandingView | null>;
}

export interface ReportBrandingService extends ReportBrandingRepository {}

export function createReportBrandingService(repository: ReportBrandingRepository): ReportBrandingService {
  return {
    get: (workspaceId, userId) => repository.get(workspaceId, userId),
    update: (input) => repository.update({ ...input, practiceName: input.practiceName.trim(), footerNote: input.footerNote?.trim() || null }),
  };
}

/**
 * White text is drawn on the accent colour. Reject colours that are too light
 * so a configured brand colour cannot make a report header unreadable.
 */
export function isAccessibleAccentColor(hex: string): boolean {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return false;
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // (1.05 / (lum + 0.05)) >= 4.5  <=>  lum <= 0.183; use 0.179 conservatively.
  return luminance <= 0.179;
}

interface BrandingRow {
  workspaceId: string; practiceName: string; accentColor: string; footerNote: string | null; updatedAt: Date | string;
}

export function createPostgresReportBrandingRepository(database: DatabaseClient): ReportBrandingRepository {
  const { sql } = database;

  return {
    async get(workspaceId, userId) {
      const [workspace] = await sql<Array<{ name: string; role: string }>>`
        SELECT w.name, wm.role FROM workspaces w
        INNER JOIN workspace_memberships wm ON wm.workspace_id = w.id
        WHERE w.id = ${workspaceId} AND wm.user_id = ${userId} LIMIT 1
      `;
      if (!workspace) return null;
      const [row] = await sql<BrandingRow[]>`
        SELECT workspace_id AS "workspaceId", practice_name AS "practiceName", accent_color AS "accentColor",
          footer_note AS "footerNote", updated_at AS "updatedAt"
        FROM workspace_report_branding WHERE workspace_id = ${workspaceId} LIMIT 1
      `;
      if (!row) {
        return {
          workspaceId,
          practiceName: workspace.name,
          accentColor: DEFAULT_REPORT_ACCENT_COLOR,
          footerNote: null,
          isDefault: true,
          updatedAt: null,
        };
      }
      return {
        workspaceId: row.workspaceId,
        practiceName: row.practiceName,
        accentColor: row.accentColor,
        footerNote: row.footerNote,
        isDefault: false,
        updatedAt: new Date(row.updatedAt).toISOString(),
      };
    },

    async update(input) {
      return sql.begin(async (tx) => {
        const [actor] = await tx<Array<{ role: string }>>`
          SELECT role FROM workspace_memberships WHERE workspace_id = ${input.workspaceId} AND user_id = ${input.userId} FOR UPDATE
        `;
        if (!actor || !["OWNER", "ADMIN"].includes(actor.role)) return null;
        const [previous] = await tx<Array<{ branding: unknown }>>`
          SELECT to_jsonb(branding) AS branding FROM workspace_report_branding branding WHERE workspace_id = ${input.workspaceId}
        `;
        const [row] = await tx<BrandingRow[]>`
          INSERT INTO workspace_report_branding (workspace_id, practice_name, accent_color, footer_note, updated_by)
          VALUES (${input.workspaceId}, ${input.practiceName}, ${input.accentColor}, ${input.footerNote}, ${input.userId})
          ON CONFLICT (workspace_id) DO UPDATE SET
            practice_name = EXCLUDED.practice_name,
            accent_color = EXCLUDED.accent_color,
            footer_note = EXCLUDED.footer_note,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()
          RETURNING workspace_id AS "workspaceId", practice_name AS "practiceName", accent_color AS "accentColor",
            footer_note AS "footerNote", updated_at AS "updatedAt"
        `;
        if (!row) return null;
        const view: ReportBrandingView = {
          workspaceId: row.workspaceId,
          practiceName: row.practiceName,
          accentColor: row.accentColor,
          footerNote: row.footerNote,
          isDefault: false,
          updatedAt: new Date(row.updatedAt).toISOString(),
        };
        await tx`INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, before_data, after_data)
          VALUES (${input.userId}, 'REPORT_BRANDING_UPDATED', 'WORKSPACE', ${input.workspaceId},
            ${previous?.branding ? JSON.stringify(previous.branding) : null}::jsonb, ${JSON.stringify(view)}::jsonb)`;
        return view;
      });
    },
  };
}
