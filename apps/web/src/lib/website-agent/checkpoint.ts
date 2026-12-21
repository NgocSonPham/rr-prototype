import { createHash } from "node:crypto"
import { z } from "zod"
import { correction, pendingKind } from "./conversation-state"
import type { BrainItem, HistoryTurn } from "./types"

const id = z.string().regex(/^[a-zA-Z0-9:_-]{1,100}$/)
const evidence = z.object({
  messageId: id, replyTo: id, sourceIds: z.array(id).max(6),
  intent: z.enum(["question", "correction", "statement"]),
  pending: z.enum(["choice", "source", "clarification"]).nullable(),
}).strict()
const schema = z.object({
  schemaVersion: z.literal(1), throughMessageId: id, through: z.number().int().positive(),
  knowledgeRevision: z.string().regex(/^[a-f0-9]{64}$/), evidence: z.array(evidence).max(12),
}).strict()
export type Checkpoint = z.infer<typeof schema>
export type CheckpointSession = {
  revision: string
  read: boolean
  previous?: Checkpoint
  candidate?: Checkpoint
  save?: () => Promise<void>
}

// A content change with the same item ID must also invalidate derived data.
export function knowledgeRevision(revision: string, items: BrainItem[]) {
  return createHash("sha256").update(revision).update(JSON.stringify(items)).digest("hex")
}

// Only typed pointers and enums are persisted. No summaries, names, values,
// tool instructions or claims are copied from visitor/model prose.
export function checkpoint(history: HistoryTurn[], through: number, revision: string, items: BrainItem[]): Checkpoint | undefined {
  const end = history[through - 1]
  if (!end?.id || end.sender !== "coco" || !end.replyTo || end.body.includes("?")) return
  const active = new Set(items.map(item => item.id))
  const waiting = new Map<string, HistoryTurn>()
  const facts = []
  for (let i = 0; i < through; i++) {
    const row = history[i]
    if (!row.id) return
    if (row.sender === "visitor") waiting.set(row.id, row)
    if (row.sender !== "coco" || !row.replyTo) continue
    const visitor = waiting.get(row.replyTo)
    if (!visitor) return
    waiting.delete(row.replyTo)
    const sourceIds = (row.citedIds ?? []).filter(source => active.has(source))
    const intent = correction(visitor.body) ? "correction" : visitor.body.includes("?") ? "question" : "statement"
    const pending = row.permission ? null : pendingKind(row.body)
    if (sourceIds.length || pending || intent === "correction") facts.push({ messageId: row.id, replyTo: row.replyTo, sourceIds, intent, pending })
  }
  if (waiting.size) return
  const parsed = schema.safeParse({ schemaVersion: 1, throughMessageId: end.id, through, knowledgeRevision: revision, evidence: facts.slice(-12) })
  return parsed.success ? parsed.data : undefined
}

export function validateCheckpoint(raw: unknown, history: HistoryTurn[], revision: string, items: BrainItem[]) {
  const candidate = schema.safeParse(raw)
  if (!candidate.success || candidate.data.knowledgeRevision !== revision || candidate.data.through >= history.length) return
  const expected = checkpoint(history, candidate.data.through, revision, items)
  return expected && JSON.stringify(expected) === JSON.stringify(candidate.data) ? expected : undefined
}
