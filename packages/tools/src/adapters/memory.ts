import type { FileRecord, FilesTable, StorageAdapter } from "../types.ts"

/** In-memory `StorageAdapter` for tests and local runs. */
export type MemoryStorage = StorageAdapter & { blobs: Map<string, string> }

export function createMemoryStorage(seed: Record<string, string> = {}): MemoryStorage {
  const blobs = new Map<string, string>(Object.entries(seed))
  return {
    blobs,
    async get(path) {
      return blobs.get(path) ?? null
    },
    async put(path, value) {
      blobs.set(path, value)
    },
  }
}

/** In-memory stand-in for the `files` table. */
export type MemoryFilesTable = FilesTable & { rows: FileRecord[] }

export function createMemoryFilesTable(seed: FileRecord[] = []): MemoryFilesTable {
  const rows = seed.map((row) => ({ ...row }))
  return {
    rows,
    async findArtifact(campaignId, name) {
      return rows.find((row) => row.campaign_id === campaignId && row.name === name) ?? null
    },
    async upsertArtifact(record) {
      const index = rows.findIndex((row) => row.id === record.id)
      if (index === -1) rows.push({ ...record })
      else rows[index] = { ...record }
    },
  }
}
