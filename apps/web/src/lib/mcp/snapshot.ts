// Version-snapshot helpers: normalising what the database returns, merging
// pushed skills and computing the diff the app shows before publish. Pure so
// the rules are tested without a database.

import type { Json } from "@rr/db"
import { isUuid } from "../widget-core"
import { readBehaviour } from "../website-agent/behaviour/types"
import { stripFrontmatter } from "./markdown"
import type { BrainRevision, ChangeSet, Skill, Snapshot } from "./types"

/** A fresh, empty snapshot for an agent that has never been published. */
export function emptySnapshot(persona = ""): Snapshot {
  return { persona, skills: [], brain_item_ids: [] }
}

/** Read a snapshot column defensively: older rows may be sparse or partial. */
export function asSnapshot(value: Json | null | undefined, fallbackPersona = ""): Snapshot {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, Json | undefined>) : {}
  const persona = typeof raw.persona === "string" ? raw.persona : fallbackPersona
  const skills: Skill[] = []
  if (Array.isArray(raw.skills)) {
    for (const entry of raw.skills) {
      if (typeof entry === "string" && entry.trim()) {
        skills.push({ name: entry, markdown: "" })
        continue
      }
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue
      const item = entry as Record<string, Json | undefined>
      const name = typeof item.name === "string" ? item.name : ""
      const markdown = typeof item.markdown === "string" ? item.markdown : typeof item.body === "string" ? item.body : ""
      if (name) skills.push({ name, markdown, ...(item.deferred === true && { deferred: true }), ...(item.off === true && { off: true }) })
    }
  }
  const ids: string[] = []
  if (Array.isArray(raw.brain_item_ids)) {
    for (const id of raw.brain_item_ids) {
      if (typeof id !== "string") continue
      const canonical = isUuid(id) ? id.toLowerCase() : id
      if (!ids.includes(canonical)) ids.push(canonical)
    }
  }
  const behaviour = readBehaviour(raw.behaviour)
  return { persona, skills, brain_item_ids: ids, ...(behaviour && { behaviour }) }
}

/** Copy so a merge never mutates a row that is already loaded. */
export function cloneSnapshot(snapshot: Snapshot): Snapshot {
  return {
    persona: snapshot.persona,
    skills: snapshot.skills.map((skill) => ({ ...skill })),
    brain_item_ids: [...snapshot.brain_item_ids],
    ...(snapshot.behaviour && { behaviour: structuredClone(snapshot.behaviour) }),
  }
}

/** A rule the reply engine uses: not switched off, not a template placeholder. */
export function skillActive(skill: Skill): boolean {
  return skill.off !== true && skill.deferred !== true
}

/**
 * Insert or replace a skill by name. Returns "added" when the name was new and
 * "updated" when it replaced an existing one; the position is kept.
 */
export function putSkill(snapshot: Snapshot, skill: Skill): "added" | "updated" {
  const at = snapshot.skills.findIndex((item) => item.name === skill.name)
  if (at < 0) {
    snapshot.skills.push({ ...skill })
    return "added"
  }
  snapshot.skills[at] = { ...skill }
  return "updated"
}

/** Add ids that were just created/updated to the snapshot list (order kept). */
export function putBrainId(snapshot: Snapshot, id: string, replaces?: string): void {
  const ids = snapshot.brain_item_ids
  const at = replaces ? ids.indexOf(replaces) : -1
  if (at >= 0) {
    ids[at] = id
  } else if (!ids.includes(id)) {
    ids.push(id)
  }
}

/**
 * Drop removed ids from the draft list (the live snapshot is untouched).
 * `missing` is the subset that was not in this draft, so the caller can warn
 * instead of failing a push that repeats a removal.
 */
export function removeBrainIds(snapshot: Snapshot, ids: string[]): { removed: string[]; missing: string[] } {
  const present = new Set(snapshot.brain_item_ids)
  const removed: string[] = []
  const missing: string[] = []
  for (const id of ids) {
    if (present.has(id)) removed.push(id)
    else missing.push(id)
  }
  const remove = new Set(removed)
  snapshot.brain_item_ids = snapshot.brain_item_ids.filter((id) => !remove.has(id))
  return { removed, missing }
}

type BrainContent = Pick<BrainRevision, "title" | "body" | "kind" | "tags" | "asks" | "status">

function sameBrainContent(before: BrainContent, after: BrainContent): boolean {
  return before.title === after.title && before.body === after.body && before.kind === after.kind && before.status === after.status
    && JSON.stringify(before.tags) === JSON.stringify(after.tags) && JSON.stringify(before.asks) === JSON.stringify(after.asks)
}

/** Compare a draft against the live version. */
export function diffSnapshots(
  live: Snapshot | null,
  draft: Snapshot | null,
  revisions: ReadonlyMap<string, BrainContent & Pick<BrainRevision, "website_lineage_id">> = new Map(),
): ChangeSet {
  const before = live ?? emptySnapshot()
  const after = draft ?? emptySnapshot()
  const liveSkills = new Map(before.skills.map((skill) => [skill.name, skill]))
  const draftSkills = new Map(after.skills.map((skill) => [skill.name, skill]))
  const skillsAdded = after.skills.filter((skill) => !liveSkills.has(skill.name)).map((skill) => skill.name)
  const skillsRemoved = before.skills.filter((skill) => !draftSkills.has(skill.name)).map((skill) => skill.name)
  const skillsChanged = after.skills
    .filter((skill) => {
      const previous = liveSkills.get(skill.name)
      return !!previous && (previous.markdown !== skill.markdown || skillActive(previous) !== skillActive(skill))
    })
    .map((skill) => skill.name)
  const groupByLineage = (ids: string[]) => new Map(ids.map((id) => [revisions.get(id)?.website_lineage_id ?? id, id]))
  const liveItems = groupByLineage(before.brain_item_ids)
  const draftItems = groupByLineage(after.brain_item_ids)
  const brainAdded = []
  const brainChanged = []
  for (const [key, id] of draftItems) {
    const previous = liveItems.get(key)
    if (!previous) brainAdded.push(id)
    else if (previous !== id) {
      const before = revisions.get(previous)
      const after = revisions.get(id)
      if (!before || !after || !sameBrainContent(before, after)) brainChanged.push({ before_id: previous, after_id: id })
    }
  }
  return {
    persona_changed: before.persona !== after.persona,
    skills_added: skillsAdded,
    skills_removed: skillsRemoved,
    skills_changed: skillsChanged,
    brain_added: brainAdded,
    brain_changed: brainChanged,
    brain_removed: [...liveItems].filter(([key]) => !draftItems.has(key)).map(([, id]) => id),
  }
}

/** A one-line summary of a brain item body, without frontmatter. */
export function itemSummary(body: string, max = 160): string {
  const text = stripFrontmatter(body).replace(/\s+/g, " ").trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
