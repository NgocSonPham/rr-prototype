import { utilization, type ContextPolicy } from "./context-budget"
import { buildMessages, REPLY_SCHEMA, type ReplyContext } from "./prompt"
import { correction } from "./conversation-state"
import { checkpoint, type Checkpoint } from "./checkpoint"
import { queryTerms } from "./text"
import type { AgentModelRequest, BrainHit, CheckFailure, HistoryTurn, TurnInput } from "./types"

export function pressure(ratio: number) {
  return ratio < 0.8 ? "normal" : ratio < 0.9 ? "observe" : "compact"
}

// Only shorten a source when the whole request would overflow. The same
// exact excerpt (and original ID) is used for prompting and validation.
function excerpt(hit: BrainHit, query: string, length: number): BrainHit {
  const { body } = hit.item
  if (body.length <= length) return hit
  const terms = new Set(queryTerms(query))
  let best = -1
  let start = 0
  for (let i = 0; i < body.length; i += Math.max(1, Math.floor(length / 2))) {
    const score = queryTerms(body.slice(i, i + length)).filter(term => terms.has(term)).length
    if (score > best) { best = score; start = i }
  }
  return { ...hit, item: { ...hit.item, body: (start ? "… " : "") + body.slice(start, start + length) + (start + length < body.length ? " …" : "") } }
}

type Pack = { request: AgentModelRequest; history: HistoryTurn[]; hits: BrainHit[]; ratio: number; originalRatio: number; compacted: boolean }

// Never bisect a reply pair, including out-of-order replies from two tabs.
export function cuts(history: HistoryTurn[]): number[] {
  const starts = new Map(history.map((row, index) => [row.id, index]))
  const safe = [0]
  let earliest = history.length
  for (let i = history.length - 1; i > 0; i--) {
    const row = history[i]
    if (row.replyTo) earliest = Math.min(earliest, starts.get(row.replyTo) ?? i)
    if (row.sender === "visitor" && earliest >= i) safe.push(i)
  }
  return safe.sort((a, b) => a - b)
}

export function packContext(input: TurnInput, sources: BrainHit[], failures: CheckFailure[], context: ReplyContext, policy: ContextPolicy): Pack | null {
  let originalRatio = 0
  const make = (history: HistoryTurn[], hits: BrainHit[], index?: Checkpoint): Pack => {
    const orientation = index && JSON.stringify(index.evidence.map(({ intent, pending, sourceIds }) => ({
      intent, pending, sources: sourceIds.filter(id => hits.some(hit => hit.item.id === id)),
    })))
    const request = { messages: buildMessages({ ...input, history }, hits, failures, { ...context, orientation }), jsonSchema: REPLY_SCHEMA }
    const ratio = utilization(request, policy)
    originalRatio ||= ratio
    return { request, history, hits, ratio, originalRatio, compacted: !!index }
  }
  const full = make(input.history, sources)
  if (pressure(full.ratio) !== "compact") return full
  const boundaries = cuts(input.history)
  const session = input.checkpoint
  if (session) {
    // Reuse only a validated prefix. A new checkpoint is always grounded
    // directly in complete raw exchanges, never in a previous summary.
    const lastCorrection = input.history.findLastIndex(row => row.sender === "visitor" && correction(row.body))
    const minimum = session.previous?.through ?? 1
    const candidates = boundaries.filter(n => n >= minimum && (lastCorrection < 0 || n <= lastCorrection) &&
      input.history[n - 1].sender === "coco" && !input.history[n - 1].body.includes("?"))
    let low = 0
    let high = candidates.length - 1
    let selected: { index: Checkpoint; packed: Pack } | undefined
    while (low <= high) {
      const mid = Math.floor((low + high) / 2)
      const through = candidates[mid]
      const index = session.previous?.through === through ? session.previous : checkpoint(input.history, through, session.revision, input.items)
      if (!index) { high = mid - 1; continue }
      const packed = make(input.history.slice(through), sources, index)
      if (packed.ratio > 0.75) low = mid + 1
      else {
        if (packed.ratio >= 0.65 || full.ratio > 1) selected = { index, packed }
        high = mid - 1
      }
    }
    if (selected) {
      session.candidate = selected.index
      if (session.read) return selected.packed
    }
  }
  if (full.ratio <= 1) return full
  const latest = boundaries[boundaries.length - 1]
  // Keep the most recent correction (including its linked exchange) when
  // recovering without a checkpoint, even across an unrelated topic.
  const edit = input.history.findLastIndex(row => row.sender === "visitor" && correction(row.body))
  const editStart = boundaries.findLast(n => n <= edit) ?? 0
  const editEnd = boundaries.find(n => n > edit) ?? latest
  const suffix = (start: number) => edit >= 0 && edit < start
    ? [...input.history.slice(editStart, editEnd), ...input.history.slice(start)]
    : input.history.slice(start)
  const recent = suffix(latest)
  let hits = [...new Map(sources.map(hit => [hit.item.id, hit])).values()]
  let best = make(recent, hits)
  const distinct = hits
  for (let size = 4096; best.ratio > 1 && hits.length && size >= 256; size /= 2) {
    hits = distinct.map(hit => excerpt(hit, input.question, size))
    best = make(recent, hits)
  }
  while (best.ratio > 1 && hits.length) {
    hits = hits.slice(0, -1)
    best = make(recent, hits)
  }
  if (best.ratio > 1) {
    // Only an oversized exchange is excerpted. Retain its correction tail
    // and original IDs. Never truncate the current question or locked rules.
    for (let size = recent.reduce((n, row) => Math.max(n, row.body.length), 1); size >= 32; size = Math.floor(size / 2)) {
      const partial = make(recent.map(row => ({ ...row, body: row.body.length > size ? "… " + row.body.slice(-size) : row.body })), hits)
      if (partial.ratio <= 1) return partial
    }
    return null
  }
  let low = 0
  let high = boundaries.length - 1
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    const candidate = make(suffix(boundaries[mid]), hits)
    if (candidate.ratio > 1) low = mid + 1
    else { high = mid; best = candidate }
  }
  return best
}
