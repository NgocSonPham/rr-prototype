// Pure rules for what a publish may contain. Shared by the versions API (the
// changes it reports, the publish guard) and the Review & publish dialog.
import { stripFrontmatter } from "../../mcp/markdown"
import type { ChangeSet } from "../../mcp/types"

type KnowledgeText = { title?: string | null; body?: string | null }

/** A knowledge item with no title and no text: it would give visitors nothing, so it cannot be published. */
export function isEmptyKnowledge(item: KnowledgeText): boolean {
  return !item.title?.trim() && !stripFrontmatter(item.body ?? "").trim()
}

/**
 * The knowledge part of a draft-versus-live change set, without ids that point
 * to items that no longer exist (`exists` is false for them). An edit whose
 * old item is gone reads as an addition; one whose new item is gone, as a
 * removal. Dangling ids are left out of the list; visitors never see them.
 */
export function knowledgeChanges(changes: Pick<ChangeSet, "brain_added" | "brain_changed" | "brain_removed">, exists: (id: string) => boolean) {
  const added = changes.brain_added.filter(exists)
  const removed = changes.brain_removed.filter(exists)
  const changed: ChangeSet["brain_changed"] = []
  for (const pair of changes.brain_changed) {
    const before = exists(pair.before_id)
    const after = exists(pair.after_id)
    if (before && after) changed.push(pair)
    else if (after) added.push(pair.after_id)
    else if (before) removed.push(pair.before_id)
  }
  return { added, changed, removed }
}
