import { stripFrontmatter } from "../../../../lib/mcp/markdown"
import { summarizeRun, type TestRunView } from "../../../../lib/website-agent/qa/owner-tests"
import { isEmptyKnowledge } from "../../../../lib/website-agent/versions/publishable"

/** One side of a draft-versus-live comparison, as the versions API returns it. */
type Item = { id?: string; title?: string; kind?: string; body?: string }
type Skill = { name: string; markdown: string; off?: boolean; deferred?: boolean }
export type DraftDiff = {
  persona: { before: string; after: string } | null
  /** Behaviour tab settings that changed (tone, language, handoff), already in words. */
  behaviour?: { key: string; label: string; before: string; after: string }[]
  skills: { added: Skill[]; changed: { before: Skill; after: Skill }[]; removed: Skill[] }
  brain: { added: Item[]; changed: { before: Item; after: Item }[]; removed: Item[] }
}

export type ChangeKind = "added" | "changed" | "removed"
export type Change = { key: string; kind: ChangeKind; title: string; before?: string; after?: string }
export type ChangeGroup = { id: "knowledge" | "behaviour" | "website"; label: string; changes: Change[] }

export const CHANGE_LABEL: Record<ChangeKind, string> = { added: "Added", changed: "Edited", removed: "Removed" }

/** "no-investment-advice" -> "No investment advice". */
export function humanize(name: string): string {
  const text = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim()
  return text ? text[0].toUpperCase() + text.slice(1) : name
}

/** Plain text for a before/after block: no front matter, no heading marks, no list dashes. */
export function readable(markdown: string): string {
  return stripFrontmatter(markdown)
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** A short excerpt that ends on a word boundary. */
export function clip(text: string, max = 280): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const space = cut.lastIndexOf(" ")
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/**
 * The comparison grouped the way an owner thinks about it: what the assistant
 * knows, how it behaves. (The website's look is not part of a version, so that
 * group only appears when a caller passes changes for it.)
 */
export function groupChanges(diff: DraftDiff | null | undefined): ChangeGroup[] {
  if (!diff) return []
  const knowledge: Change[] = [
    ...diff.brain.added.map((item): Change => ({ key: `k+${item.id}`, kind: "added", title: item.title?.trim() || "Untitled", after: readable(item.body ?? "") })),
    ...diff.brain.changed.map(({ before, after }): Change => ({
      key: `k~${after.id}`, kind: "changed", title: after.title?.trim() || "Untitled", before: readable(before.body ?? ""), after: readable(after.body ?? ""),
    })),
    ...diff.brain.removed.map((item): Change => ({ key: `k-${item.id}`, kind: "removed", title: item.title?.trim() || "Untitled", before: readable(item.body ?? "") })),
  ].filter((change) => change.kind !== "changed" || change.before !== change.after)
  const behaviour: Change[] = [
    ...(diff.persona ? [{ key: "persona", kind: "changed" as const, title: "How the assistant describes itself", before: readable(diff.persona.before), after: readable(diff.persona.after) }] : []),
    ...diff.skills.added.map((skill): Change => ({ key: `s+${skill.name}`, kind: "added", title: `Rule: ${humanize(skill.name)}`, after: readable(skill.markdown) })),
    ...(diff.behaviour ?? []).map(({ key, label, before, after }): Change => ({ key: `b~${key}`, kind: "changed", title: label, before, after })),
    ...diff.skills.changed.map(({ before, after }): Change => {
      const on = (skill: Skill) => skill.off !== true && skill.deferred !== true
      // Only the switch moved: say so instead of showing the same text twice.
      if (before.markdown === after.markdown && on(before) !== on(after)) {
        return { key: `s~${after.name}`, kind: "changed", title: `Rule turned ${on(after) ? "on" : "off"}: ${humanize(after.name)}` }
      }
      return { key: `s~${after.name}`, kind: "changed", title: `Rule: ${humanize(after.name)}`, before: readable(before.markdown), after: readable(after.markdown) }
    }),
    ...diff.skills.removed.map((skill): Change => ({ key: `s-${skill.name}`, kind: "removed", title: `Rule: ${humanize(skill.name)}`, before: readable(skill.markdown) })),
  ]
  return [
    { id: "knowledge" as const, label: "Knowledge", changes: knowledge },
    { id: "behaviour" as const, label: "Rules, handing off and tone", changes: behaviour },
  ].filter((group) => group.changes.length > 0)
}

/**
 * Knowledge items the draft would publish with no title and no text. Publish
 * stays blocked until the owner fills them in or deletes them (the versions
 * API refuses them too).
 */
export function emptyKnowledge(diff: DraftDiff | null | undefined): number {
  if (!diff) return 0
  return [...diff.brain.added, ...diff.brain.changed.map(({ after }) => after)].filter(isEmptyKnowledge).length
}

export function countChanges(groups: ChangeGroup[]): number {
  return groups.reduce((total, group) => total + group.changes.length, 0)
}

export type TestSummary = { passed: number; total: number; savedAt: string | null }

/**
 * The Test tab's latest run, when it checked exactly this draft: "n of total
 * passed" and when it ran. Null for no run, a live run, or an older draft.
 */
export function draftTestSummary(latest: TestRunView | null, draftId: string, revision: string): TestSummary | null {
  if (!latest || latest.target !== "draft" || latest.versionId !== draftId || latest.revision !== revision) return null
  const { passed, total } = summarizeRun(latest)
  return { passed, total, savedAt: latest.finishedAt ?? latest.startedAt }
}
