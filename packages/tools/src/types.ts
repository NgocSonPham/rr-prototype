// The contract the tool runtime (#31) registers: a name, a description, a JSON
// schema for the model, the effect (read / write / publish) and a plain async
// `run`. Tools never touch the database directly; they use the adapters on
// `ctx`, so tests run against in-memory fakes.

export type ToolEffect = "read" | "write" | "publish"

/** The subset of JSON Schema the built-in tools need. */
export type JsonSchema = {
  type: "object" | "array" | "string" | "number" | "integer" | "boolean"
  description?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  additionalProperties?: boolean
  items?: JsonSchema
  enum?: string[]
  maxLength?: number
}

export type ToolContext = {
  /** Fetch implementation. Defaults to the global `fetch`; tests pass a fake. */
  fetch?: typeof fetch
  /** Blob storage, keyed by `files.path`. */
  storage?: StorageAdapter
  /** The `files` table, or any adapter with the same two operations. */
  files?: FilesTable
  /** Workspace the artifact belongs to (`files.workspace_id`). */
  workspaceId?: string
  /** Request timeout for `web.fetch` in milliseconds. */
  timeoutMs?: number
  /** The campaign and task a turn works on, for tools that write to the Inbox. */
  campaignId?: string | null
  taskId?: string | null
  agentId?: string | null
  /**
   * Keeps a copy of a generated image outside Storage (the owner's Google Drive,
   * when "Save the crew's work" is on). Best effort: it never fails the tool.
   */
  keepCopy?: (file: { workspaceId: string; campaignId: string | null; fileName: string; mimeType: string; bytes: Buffer }) => Promise<void>
  /** The Inbox queue behind `approvals.create`; the worker backs it with Supabase. */
  approvals?: ApprovalsTable
  /** The Inbox adapter behind `inbox.share_kit`; the worker backs it with Supabase. */
  inbox?: InboxTable
  /**
   * One plain model call (`brand.analyze` asks for a JSON profile). The worker
   * backs it with the same LLM adapter the turn uses (`LLM_ADAPTER`).
   */
  llm?: (request: { system: string; prompt: string }) => Promise<string>
  /** The company brain (search + change requests); the worker backs it with Supabase. */
  brain?: BrainAdapter
}

/** What the `brain.*` tools need. Agents read the index; they never write items directly. */
export type BrainAdapter = {
  search(query: string, options: { kinds?: string[]; agent?: string | null; limit?: number }): Promise<import("./brain.ts").BrainHit[]>
  /** Files a change request; Ollie plans it and a person approves (lessons apply after Ollie's checks). */
  requestChange(input: { kind: "edit" | "lesson"; request: string; context: Record<string, unknown>; requestedBy: string }): Promise<{ id: string }>
}

/** What `approvals.create` hands to the Inbox adapter (#95). */
export type ApprovalRequestInput = {
  /** The Inbox card's heading, for example `Approve facebook.page.post`. */
  title: string
  /** One sentence Sonny reads before deciding. */
  detail: string
  /** The publish tool that runs once the human approves. */
  tool: string
  /** The tool input, exactly as the publish tool will receive it. */
  input: Record<string, unknown>
  /** The `content_items` row this approval is about, when there is one. */
  contentItemId?: string | null
}

/** The Inbox adapter `approvals.create` needs; the worker backs it with Supabase. */
export type ApprovalsTable = {
  create(request: ApprovalRequestInput): Promise<{ id: string }>
}

/** A plain Inbox item for a human (no pending tool call). */
export type InboxItemInput = {
  title: string
  /** Markdown body. */
  detail: string
  campaignId: string | null
  taskId: string | null
  agentId: string | null
}

export type InboxTable = {
  create(item: InboxItemInput): Promise<{ id: string }>
}

export type Tool = {
  name: string
  description: string
  input_schema: JsonSchema
  effect: ToolEffect
  /** `input` is what the model produced, so it is validated here. */
  run(input: unknown, ctx: ToolContext): Promise<unknown>
}

// --- blackboard storage ----------------------------------------------------

/** A row of the `files` table, as the blackboard uses it. */
export type FileRecord = {
  id: string
  workspace_id: string
  campaign_id: string | null
  /** The blackboard key, stored as the file name. */
  name: string
  /** Storage key for the blob (see `StorageAdapter`). */
  path: string
  /** `blackboard` for campaign artifacts. */
  kind: string | null
  mime_type: string | null
  size: number | null
  /** The task whose turn made the file (generated assets); absent keeps the stored value. */
  task_id?: string | null
  /** The agent that made it. */
  created_by?: string | null
}

export type StorageAdapter = {
  get(path: string): Promise<string | null>
  put(path: string, value: string): Promise<void>
}

export type FilesTable = {
  /**
   * The artifact for `campaignId` + `name`, or null when it was never written.
   * A null `campaignId` is a workspace-level file (the brand profile).
   */
  findArtifact(campaignId: string | null, name: string): Promise<FileRecord | null>
  /** Insert or update the row, matching on `id`. */
  upsertArtifact(record: FileRecord): Promise<void>
}
