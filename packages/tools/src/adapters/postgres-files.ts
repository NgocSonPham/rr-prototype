import type { FileRecord, FilesTable } from "../types.ts"

/**
 * The one query operation the files adapter needs. The worker passes
 * postgres.js `sql.unsafe`; tests pass a fake, so `@rr/tools` stays free of a
 * database driver.
 */
export type SqlQuery = (
  text: string,
  values: readonly unknown[],
) => Promise<Record<string, unknown>[]>

const COLUMNS = "id, workspace_id, campaign_id, name, path, kind, mime_type, size"

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

/** `bigint` columns arrive as strings from postgres.js. */
function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function toRecord(row: Record<string, unknown>): FileRecord {
  return {
    id: String(row.id),
    workspace_id: String(row.workspace_id),
    campaign_id: nullableString(row.campaign_id),
    name: String(row.name),
    path: String(row.path),
    kind: nullableString(row.kind),
    mime_type: nullableString(row.mime_type),
    size: nullableNumber(row.size),
  }
}

/**
 * The `files` table over a SQL runner (#90). Scoped to one workspace, so a
 * campaign id from another workspace can never match a blackboard entry.
 */
export function createPostgresFilesTable(query: SqlQuery, workspaceId: string): FilesTable {
  return {
    async findArtifact(campaignId, name) {
      const rows = await query(
        `select ${COLUMNS} from public.files
          where workspace_id = $1 and campaign_id is not distinct from $2::uuid and name = $3
          order by created_at desc
          limit 1`,
        [workspaceId, campaignId, name],
      )
      const row = rows[0]
      return row ? toRecord(row) : null
    },

    async upsertArtifact(record) {
      if (record.workspace_id !== workspaceId) {
        throw new Error(
          `artifact "${record.name}" belongs to workspace ${record.workspace_id}, not ${workspaceId}`,
        )
      }
      await query(
        `insert into public.files (id, workspace_id, campaign_id, name, path, kind, mime_type, size, task_id, created_by)
              values ($1, $2, $3, $4, $5, $6, $7, $8, $9::uuid, $10)
         on conflict (id) do update set
              campaign_id = excluded.campaign_id,
              name = excluded.name,
              path = excluded.path,
              kind = excluded.kind,
              mime_type = excluded.mime_type,
              size = excluded.size,
              task_id = coalesce(excluded.task_id, public.files.task_id),
              created_by = coalesce(excluded.created_by, public.files.created_by)`,
        [
          record.id,
          record.workspace_id,
          record.campaign_id,
          record.name,
          record.path,
          record.kind,
          record.mime_type,
          record.size,
          record.task_id ?? null,
          record.created_by ?? null,
        ],
      )
    },
  }
}
