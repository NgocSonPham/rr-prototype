import { demoWebsite } from "@/lib/mock/demo-website"
import { runDemo } from "@/lib/mock/demo-runner"
import { diffBehaviour } from "@/lib/website-agent/behaviour/plan"
import { getClient, IS_MOCK } from "@/lib/data/client"

export type VersionRow = {
  id: string
  number: number
  revision: string
  state: string
  source: string
  published_by: string | null
  published_at: string | null
  publish_reason: string | null
  is_live: boolean
}
export type VersionList = { agent: { id: string; name: string; live_version_id: string | null }; versions: VersionRow[] }
export type Confirmation = { version_id: string; expected_draft_revision: string; expected_live_version_id: string | null }
export type Comparison = {
  live: { number: number } | null
  draft: { number: number } | null
  diff: import("./changes").DraftDiff | null
  confirmation: Confirmation | null
}
export type Scope = { workspaceId: string; agentId: string }

const ERRORS: Record<string, string> = {
  version_conflict: "Someone changed the draft or the live version while you were looking. We reloaded the changes. Please check them and try again.",
  version_change_forbidden: "Your role in this workspace cannot publish or restore versions.",
  not_signed_in: "Please sign in again to publish.",
  empty_knowledge_item: "A knowledge item in this draft has no title and no text. Fill it in or delete it in Knowledge, then publish.",
}

export class PublishRequestError extends Error {
  constructor(readonly code: string) {
    super(ERRORS[code] ?? "That did not work. Please try again.")
  }
}

/** Signed-in POST to the versions API (list, diff, publish, rollback). */
export async function versionsRequest<T>(scope: Scope, action: string, fields: Record<string, unknown> = {}, report?: (label: string) => void): Promise<T> {
  if (IS_MOCK) {
    const state = demoWebsite(scope)
    const live = state.history.get(state.live)!
    const draft = state.draft
    const id = (n: number) => `mock-v${n}`
    if (action === "list") {
      const versions = Array.from(state.history.keys()).reverse().map(number => ({
        id: id(number), number, revision: String(number), state: "published", source: "studio",
        published_by: "San Eng", published_at: null, publish_reason: "Book 2 launch", is_live: number === state.live,
      }))
      return { agent: { id: scope.agentId, name: "Coco", live_version_id: id(state.live) }, versions } as T
    }
    if (action === "diff") {
      const comparison: Comparison = {
        live: { number: state.live }, draft: draft && { number: state.next },
        confirmation: draft && { version_id: id(state.next), expected_draft_revision: String(state.revision), expected_live_version_id: id(state.live) },
        diff: draft && {
          persona: draft.persona === live.persona ? null : { before: live.persona, after: draft.persona },
          behaviour: diffBehaviour(live.behaviour, draft.behaviour),
          skills: {
            added: draft.skills.filter(s => !live.skills.some(l => l.name === s.name)),
            removed: live.skills.filter(s => !draft.skills.some(d => d.name === s.name)),
            changed: draft.skills.flatMap(after => {
              const before = live.skills.find(s => s.name === after.name)
              return before && JSON.stringify(before) !== JSON.stringify(after) ? [{ before, after }] : []
            }),
          },
          brain: { added: [], removed: [], changed: [] },
        },
      }
      return comparison as T
    }
    await runDemo(["Validating Coco instructions…", "Publishing to workoptional.ai…"], report)
    if (action === "publish" && draft && draft === state.draft) {
      state.live = state.next++
      state.history.set(state.live, draft)
      state.draft = null
    } else if (action === "rollback") {
      const target = [...state.history.keys()].find(n => id(n) === fields.version_id)
      if (!target) throw new PublishRequestError("version_conflict")
      state.live = target
    } else throw new PublishRequestError("version_conflict")
    return { ok: true, version_id: id(state.live) } as T
  }
  const client = getClient()
  const { data } = (await client?.auth.getSession()) ?? { data: { session: null } }
  if (!data.session) throw new PublishRequestError("not_signed_in")
  const response = await fetch("/api/website-agent/versions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ action, workspace_id: scope.workspaceId, agent_id: scope.agentId, ...fields }),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new PublishRequestError(typeof result.error === "string" ? result.error : "failed")
  return result
}
