// The Behaviour tab's draft writes. It shares the Knowledge tab's store: reads
// through the signed-in member's client, writes through
// save_website_agent_knowledge (the writer-role check plus the existing
// revision-checked save_website_agent_draft transaction), with no new Brain
// rows. The same `revision` token guards every write: a stale one answers 409
// with the fresh state.

import { emptySnapshot } from "../../mcp/snapshot"
import type { Snapshot } from "../../mcp/types"
import { revisionToken } from "../knowledge/items"
import type { Actor, KnowledgeStore, Loaded, Scope } from "../knowledge/service"
import {
  BehaviourError,
  checkRule,
  checkSettings,
  planRuleDelete,
  planRuleSave,
  planRuleToggle,
  planSettings,
  rulesOf,
  type BehaviourEdit,
} from "./plan"
import type { Rule } from "./rules"
import { behaviourOf, type Behaviour } from "./types"

export type BehaviourState = {
  /** Echo on the next write. */
  revision: string
  can_write: boolean
  /** The tab shows the draft when there is one, else the live version. */
  has_draft: boolean
  behaviour: Behaviour
  rules: Rule[]
}

export type BehaviourWrite = BehaviourState & {
  /** False when the request changed nothing (no write, same revision). */
  changed: boolean
  /** The rule the write touched (a new rule's generated name). */
  name?: string
}

function baseOf(loaded: Loaded): Snapshot {
  return loaded.draft?.snapshot ?? loaded.live?.snapshot ?? emptySnapshot(loaded.agent.persona)
}

function stateOf(loaded: Loaded): BehaviourState {
  const base = baseOf(loaded)
  return {
    revision: revisionToken(loaded.agent.live_version_id, loaded.draft),
    can_write: loaded.canWrite,
    has_draft: !!loaded.draft,
    behaviour: behaviourOf(base.behaviour),
    rules: rulesOf(base, loaded.draft ? loaded.live?.snapshot ?? null : null),
  }
}

export async function getBehaviour(store: KnowledgeStore, scope: Scope): Promise<BehaviourState> {
  return stateOf(await store.load(scope))
}

async function write(
  store: KnowledgeStore, scope: Scope, actor: Actor, expected: string, plan: (base: Snapshot) => BehaviourEdit,
): Promise<BehaviourWrite> {
  const loaded = await store.load(scope)
  if (!loaded.canWrite) throw new BehaviourError("forbidden", 403)
  if (revisionToken(loaded.agent.live_version_id, loaded.draft) !== expected) {
    throw new BehaviourError("draft_conflict", 409, { state: stateOf(loaded) })
  }
  const edit = plan(baseOf(loaded))
  if (!edit) return { ...stateOf(loaded), changed: false }

  const saved = await store.save(scope, {
    liveVersionId: loaded.agent.live_version_id,
    draftRevision: loaded.draft?.revision ?? null,
    snapshot: edit.snapshot,
    newRows: [],
    actor,
  })
  if (!saved.ok) {
    if (saved.code === "forbidden") throw new BehaviourError("forbidden", 403)
    throw new BehaviourError("draft_conflict", 409, { state: stateOf(await store.load(scope)) })
  }
  const next = stateOf({ ...loaded, draft: { ...saved.draft, snapshot: edit.snapshot } })
  return { ...next, changed: true, ...(edit.name && { name: edit.name }) }
}

export function saveSettings(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, raw: unknown) {
  const patch = checkSettings(raw)
  return write(store, scope, actor, revision, (base) => planSettings(base, patch))
}

export function saveRule(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, raw: unknown) {
  const rule = checkRule(raw)
  return write(store, scope, actor, revision, (base) => planRuleSave(base, rule))
}

export function toggleRule(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, name: string, on: boolean) {
  return write(store, scope, actor, revision, (base) => planRuleToggle(base, name, on))
}

export function deleteRule(store: KnowledgeStore, scope: Scope, actor: Actor, revision: string, name: string) {
  return write(store, scope, actor, revision, (base) => planRuleDelete(base, name))
}
