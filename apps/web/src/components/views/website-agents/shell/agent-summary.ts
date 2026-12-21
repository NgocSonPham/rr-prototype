import type { Tone, WebsiteAgentData } from "@/lib/data/website-agents"

/** What the header's publish bar shows. */
export type PublishSummary = {
  /** Draft changes not yet live (0 when everything is published). */
  pending: number
  /** There is a draft the person can review and publish. */
  canPublish: boolean
  /** The draft's version name (e.g. "v3"), when there is one. */
  draftVersion: string | null
  /** "2 unpublished changes", "Draft not published yet" or "All changes published". */
  label: string
}

export type StatusSummary = { label: string; tone: Tone }

/** Draft versus live, from the version history the store already reads. */
export function publishSummary(data: WebsiteAgentData): PublishSummary {
  const live = data.live
  const draftVersion = live ? live.overview.draftVersion : data.publish.version || null
  const pending = live ? (draftVersion ? live.diff.length : 0) : Number.parseInt(data.publish.changes, 10) || 0
  const liveVersion = data.agent.live.version
  // A first draft with nothing live yet is still something to publish.
  const canPublish = !!draftVersion && (pending > 0 || !liveVersion)
  const label = !canPublish ? "All changes published"
    : pending > 0 ? `${pending} unpublished ${pending === 1 ? "change" : "changes"}`
    : "Draft not published yet"
  return { pending, canPublish, draftVersion, label }
}

/** The status chip: is the assistant answering visitors, and with which version. */
export function statusSummary(data: WebsiteAgentData): StatusSummary {
  const version = data.agent.live.version
  if (!version) return { label: "Not live yet", tone: "plain" }
  if (data.live?.site && !data.live.site.enabled) return { label: `Paused · ${version}`, tone: "warn" }
  return { label: `Live · ${version}`, tone: "ok" }
}
