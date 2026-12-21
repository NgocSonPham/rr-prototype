import type { Database } from "@rr/db"
import { createHash } from "node:crypto"
import { knowledgeRevision, validateCheckpoint, type CheckpointSession } from "./checkpoint"
import type { Client } from "./store"
import type { HistoryTurn, BrainItem } from "./types"

type Identity = { workspaceId: string; agentId: string; widgetId: string } &
  ({ surface: "live"; conversationId: string; visitorId: string } |
   { surface: "practice" | "preview"; runId: string; authorId: string })

type Scope = Identity & { versionId: string; revision: string }

export function scopeKey(scope: Identity) {
  return createHash("sha256").update(JSON.stringify([
    scope.workspaceId, scope.agentId, scope.widgetId, scope.surface,
    ...(scope.surface === "live" ? [scope.conversationId, scope.visitorId] : [scope.runId, scope.authorId]),
  ])).digest("hex")
}

export function participates(mode: string | undefined, scope: Identity, percent: number) {
  if (mode !== "practice" && mode !== "live") return false
  return scope.surface !== "live" || (mode === "live" && percent > 0 && percent <= 100 &&
    Number.parseInt(scopeKey(scope).slice(0, 8), 16) % 10000 < percent * 100)
}

// Called only after a signed visitor claim or a QA lease, and committed only
// after successful persistence of the corresponding reply. Cache errors fail
// back to raw context. The compare-and-set never retries a lost generation.
export async function openCheckpoint(client: Client, scope: Scope, history: HistoryTurn[], items: BrainItem[],
  env: Record<string, string | undefined> = process.env): Promise<CheckpointSession | undefined> {
  const percent = Number(env.RR_CONTEXT_LIVE_PERCENT)
  const read = participates(env.RR_CHECKPOINT_READ, scope, percent)
  const write = participates(env.RR_CHECKPOINT_WRITE, scope, percent)
  if (!read && !write) return
  const key = scopeKey(scope)
  try {
    const identity = {
      scope_key: key, workspace_id: scope.workspaceId, agent_id: scope.agentId, widget_id: scope.widgetId, surface: scope.surface,
      ...(scope.surface === "live" ? { conversation_id: scope.conversationId } : { run_id: scope.runId, author_id: scope.authorId }),
    }
    const { data, error } = await client.from("website_context_checkpoints").select("generation, payload")
      .match(identity).abortSignal(AbortSignal.timeout(400)).maybeSingle()
    if (error) return
    const revision = knowledgeRevision(scope.revision, items)
    const previous = read && data ? validateCheckpoint(data.payload, history, revision, items) : undefined
    const session: CheckpointSession = { read, revision, previous }
    if (write) session.save = async () => {
      const next = session.candidate
      if (!next || next.through <= (previous?.through ?? 0)) return
      const row: Database["public"]["Tables"]["website_context_checkpoints"]["Insert"] = {
        conversation_id: null, author_id: null, run_id: null, ...identity,
        version_id: scope.versionId, revision: scope.revision, payload: next,
      }
      try {
        const table = client.from("website_context_checkpoints")
        const query = data ? table.update(row).match(identity).eq("generation", data.generation) : table.insert(row)
        const saved = await query.abortSignal(AbortSignal.timeout(400))
        if (saved.error) console.warn("[website-context] checkpoint write skipped")
      } catch {
        console.warn("[website-context] checkpoint unavailable")
      }
    }
    return session
  } catch {
    return
  }
}
