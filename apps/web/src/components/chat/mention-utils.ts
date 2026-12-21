import type { ChatAgent } from "./types"

export type MentionTrigger = {
  /** Character index of the `@` character. */
  start: number
  /** Characters typed after `@` up to the cursor. */
  query: string
}

export type MentionSegment = {
  text: string
  agent?: ChatAgent
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * Detects an active `@mention` query ending at `cursorPos`.
 * Ignores emails (requires start-of-text or whitespace before `@`)
 * and ignores text inside an odd number of inline backticks.
 */
export function detectMentionTrigger(text: string, cursorPos: number): MentionTrigger | null {
  const safePos = Math.max(0, Math.min(cursorPos, text.length))
  const before = text.slice(0, safePos)
  if ((before.match(/`/g) || []).length % 2 === 1) return null
  const match = /(?:^|\s)@([^\s@]*)$/.exec(before)
  if (!match) return null
  const query = match[1] ?? ""
  return {
    start: safePos - query.length - 1,
    query,
  }
}

/**
 * Filters and ranks agents by query (case-insensitive):
 * 1. Name starts with query
 * 2. Name contains query
 * 3. Role contains query
 * Preserves original order within each priority tier.
 */
export function filterMentionAgents(agents: readonly ChatAgent[], query: string): ChatAgent[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...agents]
  const nameStarts: ChatAgent[] = []
  const nameIncludes: ChatAgent[] = []
  const roleIncludes: ChatAgent[] = []
  for (const agent of agents) {
    const name = agent.name.toLowerCase()
    if (name.startsWith(q)) {
      nameStarts.push(agent)
    } else if (name.includes(q)) {
      nameIncludes.push(agent)
    } else if (agent.role.toLowerCase().includes(q)) {
      roleIncludes.push(agent)
    }
  }
  return [...nameStarts, ...nameIncludes, ...roleIncludes]
}

/**
 * Inserts `@` at the current selection range cleanly:
 * - No leading space when the textarea is empty or the preceding char is already whitespace.
 * - Prepends a single space only when immediately preceded by a non-whitespace character.
 */
export function insertAtCursor(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  token = "@",
): { text: string; cursor: number } {
  const start = Math.max(0, Math.min(selectionStart, text.length))
  const end = Math.max(start, Math.min(selectionEnd, text.length))
  const prevChar = start > 0 ? text.slice(start - 1, start) : ""
  const needsLeadingSpace = start > 0 && !/\s/.test(prevChar)
  const inserted = (needsLeadingSpace ? " " : "") + token
  const nextText = text.slice(0, start) + inserted + text.slice(end)
  return {
    text: nextText,
    cursor: start + inserted.length,
  }
}

/**
 * Filters mention IDs so only agents whose `@Name` still exists in `text` are retained.
 */
export function pruneMentionIds(
  text: string,
  mentionIds: readonly string[],
  agents: readonly ChatAgent[],
): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of mentionIds) {
    if (seen.has(id)) continue
    const agent = agents.find((a) => a.id === id)
    if (agent && text.includes("@" + agent.name)) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

/**
 * Extracts all agent IDs referenced as `@AgentName` in `text`, preserving any
 * still-present IDs from `existingMentions` first. Matches longer agent names
 * first so prefixes (e.g. `@Inky` vs `@Inky Pro`) don't double-match.
 */
export function extractMentionIds(
  text: string,
  agents: readonly ChatAgent[],
  existingMentions: readonly string[] = [],
): string[] {
  if (!text || agents.length === 0) return []
  const byLongest = [...agents].sort((a, b) => b.name.length - a.name.length)
  const matched = new Set<string>()
  let remaining = text
  for (const agent of byLongest) {
    const token = "@" + agent.name
    if (remaining.includes(token)) {
      matched.add(agent.id)
      remaining = remaining.split(token).join(" ")
    }
  }
  const ordered: string[] = []
  const seen = new Set<string>()
  for (const id of existingMentions) {
    if (matched.has(id) && !seen.has(id)) {
      seen.add(id)
      ordered.push(id)
    }
  }
  for (const agent of agents) {
    if (matched.has(agent.id) && !seen.has(agent.id)) {
      seen.add(agent.id)
      ordered.push(agent.id)
    }
  }
  return ordered
}

/**
 * Replaces the active `@query` trigger span with `@AgentName` (and a trailing space when
 * not already followed by whitespace) and updates the selected mention ID list.
 */
export function insertMentionToken(
  text: string,
  triggerStart: number,
  selectionEnd: number,
  agent: ChatAgent,
  currentMentions: readonly string[],
  agents: readonly ChatAgent[],
): { text: string; mentions: string[]; cursor: number } {
  const start = Math.max(0, Math.min(triggerStart, text.length))
  const end = Math.max(start, Math.min(selectionEnd, text.length))
  const after = text.slice(end)
  const needsTrailingSpace = after.length === 0 || !/^\s/.test(after)
  const token = "@" + agent.name + (needsTrailingSpace ? " " : "")
  const nextText = text.slice(0, start) + token + after
  const cursor = start + token.length

  const alreadyHasSame = currentMentions.some((id) => {
    if (id === agent.id) return true
    const existing = agents.find((a) => a.id === id)
    return existing?.name === agent.name
  })
  const candidate = alreadyHasSame ? [...currentMentions] : [...currentMentions, agent.id]
  const mentions = pruneMentionIds(nextText, candidate, agents)

  return { text: nextText, mentions, cursor }
}

/**
 * Splits a string into plain text and matched `@AgentName` segments for
 * both composer overlay highlights and rendered user message pills.
 */
export function splitMentionSegments(
  text: string,
  agents: readonly ChatAgent[],
  mentionIds: readonly string[],
): MentionSegment[] {
  if (!text || !mentionIds.length || !agents.length) return [{ text }]
  const named = agents
    .filter((a) => mentionIds.includes(a.id))
    .sort((a, b) => b.name.length - a.name.length)
  if (!named.length) return [{ text }]

  const pattern = new RegExp(`(@(?:${named.map((a) => escapeRegex(a.name)).join("|")}))`, "g")
  return text.split(pattern).map((part) => {
    const agent = named.find((a) => "@" + a.name === part)
    return agent ? { text: part, agent } : { text: part }
  })
}

/**
 * Returns all sessionStorage keys used to store unsent drafts for a thread
 * across both legacy Desk (`baseKey`) and RR06 Conversation (`${baseKey}:6`).
 */
export function draftStorageKeys(baseKey: string): [string, string] {
  return [baseKey, `${baseKey}:6`]
}

/**
 * Checks whether a thread currently has a non-empty unsent draft in storage
 * under either the Desk key or the RR06 `:6` key.
 */
export function hasUnsentDraft(storage: Pick<Storage, "getItem"> | null | undefined, baseKey: string): boolean {
  if (!storage) return false
  for (const key of draftStorageKeys(baseKey)) {
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw) as { text?: unknown; mentions?: unknown } | null
      if (parsed && typeof parsed === "object") {
        const hasText = typeof parsed.text === "string" && parsed.text.trim().length > 0
        const hasMentions = Array.isArray(parsed.mentions) && parsed.mentions.length > 0
        if (hasText || hasMentions) return true
      } else if (raw.trim().length > 0) {
        return true
      }
    } catch {
      // Non-JSON non-empty legacy string counts as a draft
      return true
    }
  }
  return false
}
