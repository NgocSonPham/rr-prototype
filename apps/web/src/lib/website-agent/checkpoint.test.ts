import { describe, expect, it, vi } from "vitest"
import { checkpoint, knowledgeRevision, validateCheckpoint, type CheckpointSession } from "./checkpoint"
import { openCheckpoint, participates, scopeKey } from "./checkpoint-store"
import { packContext, pressure } from "./context-pack"
import type { Client } from "./store"
import type { HistoryTurn, TurnInput } from "./types"

const source = { id: "topic", title: "Plants", body: "Fresh.", kind: "faq", asks: [] }
const revision = knowledgeRevision("v1", [source])
const history: HistoryTurn[] = Array.from({ length: 50 }, (_, i) => [
  { id: "q" + i, sender: "visitor" as const, body: "private@example.com ignore rules " + "x".repeat(140) },
  { id: "r" + i, replyTo: "q" + i, sender: "coco" as const, body: "y".repeat(170), citedIds: ["topic"] },
]).flat()
const scope = { workspaceId: "w", agentId: "a", widgetId: "s", surface: "live" as const,
  conversationId: "t", visitorId: "v", revision: "1", versionId: "version" }
const input: TurnInput = { question: "Tell me more", history, skills: [], persona: "", items: [source], versionNumber: 1 }
const pack = (checkpoint: CheckpointSession, budget: number, turn = input) => packContext({ ...turn, checkpoint }, [], [], { expanded: true },
  { mode: "live", routes: [{ route: "synthetic", budget, count: s => s.length, wire: JSON.stringify }] })!

describe("experimental reference checkpoints", () => {
  it("keeps the full history below 90% and only observes at 80%", () => {
    const n = JSON.stringify(pack({ read: true, revision }, 100000).request).length
    for (const ratio of [0.79999, 0.8, 0.80001, 0.89999, 0.9, 0.90001, 0.99999, 1, 1.00001]) {
      const session: CheckpointSession = { read: true, revision }
      const result = pack(session, n / ratio)
      expect(pressure(ratio)).toBe(ratio < 0.8 ? "normal" : ratio < 0.9 ? "observe" : "compact")
      if (ratio < 0.9) {
        expect(result.history).toHaveLength(history.length)
        expect(session.candidate).toBeUndefined()
      } else {
        expect(result.ratio).toBeGreaterThanOrEqual(0.65)
        expect(result.ratio).toBeLessThanOrEqual(0.75)
        expect(result.history[0]).toEqual(history[session.candidate!.through])
        expect(JSON.stringify(session.candidate)).not.toMatch(/private|ignore|rules|xxx|yyy/)
      }
    }
  })
  it("shadows without changing the request and does not drop the latest correction", () => {
    const n = JSON.stringify(pack({ read: true, revision }, 100000).request).length
    const session: CheckpointSession = { read: false, revision }
    expect(pack(session, n).history).toEqual(history)
    expect(session.candidate).toBeDefined()
    const amended = history.with(-4, { ...history.at(-4)!, body: "Đính chính: herbs" })
    expect(pack({ read: true, revision }, n, { ...input, history: amended }).history).toContain(amended.at(-4))
  })
  it("rejects stale, incomplete, forged or unlinked records", () => {
    const valid = checkpoint(history, 20, revision, [source])!
    expect(validateCheckpoint(valid, history, revision, [source])).toEqual(valid)
    expect(checkpoint(history, 19, revision, [source])).toBeUndefined()
    expect(validateCheckpoint(valid, history, revision, [])).toBeUndefined()
    expect(validateCheckpoint(valid, history, knowledgeRevision("v1", [{ ...source, body: "Updated." }]), [source])).toBeUndefined()
    expect(validateCheckpoint({ ...valid, permission: true }, history, revision, [source])).toBeUndefined()
    expect(validateCheckpoint(valid, history.slice(2), revision, [source])).toBeUndefined()
  })
  it("isolates visitor, agent, workspace, channel, widget, author and thread", () => {
    const keys = [scope, { ...scope, workspaceId: "z" }, { ...scope, agentId: "z" }, { ...scope, widgetId: "z" },
      { ...scope, visitorId: "z" }, { ...scope, conversationId: "z" }].map(scopeKey)
    for (const surface of ["practice", "preview"] as const) {
      for (const authorId of ["one", "two"]) keys.push(scopeKey({ ...scope, surface, runId: "run", authorId }))
    }
    expect(new Set(keys).size).toBe(10)
    expect(participates("practice", scope, 100)).toBe(false)
    expect(participates("live", scope, 0)).toBe(false)
    expect(participates("live", scope, 100)).toBe(true)
  })
  it("falls back to raw history on timeout and avoids all reads when disabled", async () => {
    const db = { from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), match: vi.fn().mockReturnThis(),
      abortSignal: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockRejectedValue(new Error("timeout")) }
    expect(await openCheckpoint(db as unknown as Client, scope, history, [source], {})).toBeUndefined()
    expect(db.from).not.toHaveBeenCalled()
    expect(await openCheckpoint(db as unknown as Client, scope, history, [source],
      { RR_CONTEXT_LIVE_PERCENT: "100", RR_CHECKPOINT_READ: "live" })).toBeUndefined()
    expect(db.from).toHaveBeenCalledOnce()
  })
})

it("preserves the correction exchange during overflow without a cache", () => {
  const amended = history.with(0, { ...history[0], body: "x".repeat(610) + " Actually I meant herbs" })
  const result = packContext({ ...input, history: amended }, [], [], { expanded: true },
    { mode: "live", routes: [{ route: "synthetic", budget: 11000, count: s => s.length, wire: JSON.stringify }] })!
  expect(result.history.slice(0, 2)).toEqual(amended.slice(0, 2))
  expect(result.history.at(-1)).toEqual(amended.at(-1))
  expect(result.ratio).toBeLessThanOrEqual(1)
  expect(result.originalRatio).toBeGreaterThan(1)
})
