// Shapes of the Knowledge tab API. A knowledge item is one Brain row of a
// website agent, addressed by its lineage id (stable across edits); every edit
// writes a new immutable row on that lineage into the agent's draft version.
// Kept free of Node imports so the browser screen can import the types and
// limits from here.

export const KNOWLEDGE_KINDS = ["faq", "product", "policy", "page", "note"] as const
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number]

/** new / edited / deleted compare the draft with the live version; unchanged otherwise. */
export type KnowledgeStatus = "new" | "edited" | "deleted" | "unchanged"

/** manual | mcp | url | import:<upload id> */
export type KnowledgeSource = "manual" | "mcp" | "url" | `import:${string}`

export type KnowledgeItem = {
  /** Lineage id: stays the same across edits. Use it for get/update/delete/restore. */
  id: string
  /** The immutable Brain row the draft (or, for a deleted item, the live version) points at. */
  revision_id: string
  kind: KnowledgeKind
  title: string
  /** Markdown. Render it sanitized (no raw HTML), see the PR notes. */
  body: string
  /** Other ways visitors ask this (FAQ alternative questions). */
  questions: string[]
  source: KnowledgeSource
  status: KnowledgeStatus
  in_live: boolean
  in_draft: boolean
  updated_at: string
  updated_by: string | null
  /** How often a reply used this item; 0 until the reply path records usage. */
  usage_count: number
  /** The owner's category (organisation only: not part of the draft, never published). Null: uncategorized. */
  category_id: string | null
}

export type KnowledgeVersionRef = { version_id: string; number: number }

export type KnowledgeState = {
  agent: { id: string; name: string }
  live: KnowledgeVersionRef | null
  draft: (KnowledgeVersionRef & { updated_at: string }) | null
  /** Opaque optimistic-concurrency token: echo it as `revision` on every write. */
  revision: string
  /** The signed-in member may edit the draft (owner, admin or member; not viewer). */
  can_write: boolean
  counts: { total: number; new: number; edited: number; deleted: number }
  items: KnowledgeItem[]
}

/** The editable fields of an item, as the browser sends them. */
export type KnowledgeInput = {
  kind: KnowledgeKind
  title: string
  body: string
  questions?: string[]
}

export const KNOWLEDGE_LIMITS = {
  title: 200,
  body: 20_000,
  questions: 20,
  question: 300,
} as const

// --- import -------------------------------------------------------------------------

export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024
export const UPLOAD_EXTENSIONS = ["md", "txt", "pdf", "docx"] as const
export type UploadFileKind = (typeof UPLOAD_EXTENSIONS)[number]
/** The overlay steps: queued (waiting for the file) → reading → converting → ready | failed. */
export const UPLOAD_STATUSES = ["queued", "reading", "converting", "ready", "failed", "accepted", "discarded"] as const
export type UploadStatus = (typeof UPLOAD_STATUSES)[number]

/**
 * Where the model puts an imported part: knowledge (the default), a Behaviour
 * rule, a Test (a visitor question and what a good answer does), the opening
 * message, or left out (internal notes, logs, drafts: shown so the owner sees
 * what was dropped).
 */
export const IMPORT_USES = ["knowledge", "rule", "test", "greeting", "skip"] as const
export type ImportUse = (typeof IMPORT_USES)[number]

/**
 * One proposed item in an upload's preview. `key` is stable within the upload;
 * no `use` means knowledge. `unsorted`: the model could not read this part, so
 * it was split by headings and waits, unticked, for the owner.
 */
export type PreviewItem = KnowledgeInput & { key: string; questions: string[]; use?: ImportUse | "unsorted"; note?: string }

export type UploadSummary = {
  id: string
  agent_id: string
  file_name: string
  size_bytes: number
  mime: string
  file_kind: UploadFileKind
  status: UploadStatus
  /** A short machine code when failed, e.g. unreadable_file, no_text, timed_out. */
  error: string | null
  /** A plain-English sentence for `error`. */
  error_message: string | null
  /** Items in the preview (ready) or written to the draft (accepted). */
  item_count: number
  items_created: number
  /** model = converted by the AI model; fallback = split by headings without the model; mixed = both. */
  converter: "model" | "fallback" | "mixed" | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type UploadDetail = UploadSummary & {
  preview: PreviewItem[]
  warnings: string[]
}

export type TestSync = { created: number; updated: number; unchanged: number; review: number; failed: string[] }
