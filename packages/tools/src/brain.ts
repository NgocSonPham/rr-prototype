// The company brain (pure parts): how items are split into indexed chunks,
// how search hits are packed into a token budget for one agent turn, and the
// shape and checks of a change plan. Browser-safe (`@rr/tools/brain`): the
// web screen shows the same plan the worker applies.
//
// Storage follows the usual retrieval practice:
// * small chunks (~200 tokens, never over ~400) split on headings and
//   paragraphs, each prefixed with "Title › Heading" so it reads on its own;
// * agents retrieve the top chunks for their question within a budget
//   (default 1,200 tokens) instead of loading whole documents;
// * lessons and instructions are short items, pulled in only when relevant
//   to the task at hand (and to the agent they apply to).

export const BRAIN_KINDS = ["fact", "policy", "faq", "product", "brand", "lesson", "instruction", "complaint"] as const
export type BrainKind = (typeof BRAIN_KINDS)[number]

/** Kinds that only add guidance: Ollie checks them, but they need no approval. */
export const LEARNING_KINDS: readonly BrainKind[] = ["lesson", "instruction", "complaint"]

export const CHUNK_TARGET_TOKENS = 200
export const CHUNK_MAX_TOKENS = 400
export const DEFAULT_BUDGET_TOKENS = 1200
export const MAX_ITEM_CHARS = 20000

export function isBrainKind(value: unknown): value is BrainKind {
  return typeof value === "string" && (BRAIN_KINDS as readonly string[]).includes(value)
}

/** Rough token count: ~4 characters per token for English, a bit more for Vietnamese. */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4))
}

export type Chunk = { ord: number; heading: string; content: string; tokens: number }

/** Splits a long paragraph on sentence ends so no piece is over the max. */
function splitLong(paragraph: string, maxChars: number): string[] {
  if (paragraph.length <= maxChars) return [paragraph]
  const sentences = paragraph.match(/[^.!?\n]+[.!?]*\s*/g) ?? [paragraph]
  const out: string[] = []
  let current = ""
  for (const sentence of sentences) {
    if (current.length + sentence.length > maxChars && current !== "") {
      out.push(current.trim())
      current = ""
    }
    if (sentence.length > maxChars) {
      for (let i = 0; i < sentence.length; i += maxChars) out.push(sentence.slice(i, i + maxChars).trim())
    } else current += sentence
  }
  if (current.trim() !== "") out.push(current.trim())
  return out
}

/**
 * Splits an item into chunks: by markdown headings first, then paragraphs,
 * packed up to ~200 tokens, never over ~400. Every chunk's heading is
 * "Title" or "Title › Section", so a chunk read alone still says what it is.
 */
export function chunkItem(title: string, body: string): Chunk[] {
  const targetChars = CHUNK_TARGET_TOKENS * 4
  const maxChars = CHUNK_MAX_TOKENS * 4
  const sections: { heading: string; text: string }[] = []
  let heading = title.trim()
  let buffer: string[] = []
  const flush = () => {
    const text = buffer.join("\n").trim()
    if (text !== "") sections.push({ heading, text })
    buffer = []
  }
  for (const line of body.replace(/\r\n/g, "\n").split("\n")) {
    const match = /^#{1,6}\s+(.+)$/.exec(line.trim())
    if (match) {
      flush()
      heading = `${title.trim()} › ${match[1].trim()}`
    } else buffer.push(line)
  }
  flush()
  if (sections.length === 0) sections.push({ heading: title.trim(), text: title.trim() })

  const chunks: Chunk[] = []
  for (const section of sections) {
    const paragraphs = section.text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .flatMap((p) => splitLong(p, maxChars))
    let current = ""
    const push = () => {
      if (current.trim() === "") return
      const content = current.trim()
      chunks.push({ ord: chunks.length, heading: section.heading, content, tokens: estimateTokens(`${section.heading}\n${content}`) })
      current = ""
    }
    for (const paragraph of paragraphs) {
      if (current !== "" && current.length + paragraph.length + 2 > targetChars) push()
      current = current === "" ? paragraph : `${current}\n\n${paragraph}`
    }
    push()
  }
  return chunks
}

export type BrainHit = {
  chunkId: string
  itemId: string
  kind: BrainKind
  title: string
  heading: string
  content: string
  tokens: number
  rank: number
}

/**
 * The best hits that fit the budget, at most `perItem` chunks from one item
 * (so one long document cannot crowd out everything else). Order is kept.
 */
export function packHits(hits: BrainHit[], budgetTokens = DEFAULT_BUDGET_TOKENS, perItem = 2): BrainHit[] {
  const out: BrainHit[] = []
  const perItemCount = new Map<string, number>()
  let used = 0
  for (const hit of hits) {
    const count = perItemCount.get(hit.itemId) ?? 0
    if (count >= perItem) continue
    if (used + hit.tokens > budgetTokens) continue
    out.push(hit)
    used += hit.tokens
    perItemCount.set(hit.itemId, count + 1)
  }
  return out
}

/** Hits as a prompt section; each line carries the item id so answers can cite it. */
export function brainSection(title: string, hits: BrainHit[], intro: string): string {
  if (hits.length === 0) return ""
  return [`## ${title}`, intro, "", ...hits.map((hit) => `[${hit.itemId}] (${hit.kind}) ${hit.heading}\n${hit.content}`)].join("\n\n")
}

/** The brand kit fields that differ between two profiles, as patches (for a Brand kit change request). */
export function brandDiff(before: unknown, after: unknown): { path: string; value: unknown }[] {
  const at = (obj: unknown, path: string) =>
    path.split(".").reduce<unknown>((o, key) => (o && typeof o === "object" ? (o as Record<string, unknown>)[key] : undefined), obj)
  return BRAND_PATHS.flatMap((path) => {
    const a = at(before, path)
    const b = at(after, path)
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null) ? [] : [{ path, value: b ?? null }]
  })
}

// --- change plans ---------------------------------------------------------------------

export type PlanOp =
  | { op: "create"; kind: BrainKind; title: string; body: string; tags: string[]; appliesTo: string[]; reason: string }
  | { op: "update"; itemId: string; title: string; body: string; tags: string[]; appliesTo: string[]; reason: string }
  | { op: "archive"; itemId: string; reason: string }

/** A brand kit field the plan changes, as a dotted path into the profile. */
export type BrandPatch = { path: string; value: unknown; reason: string }

export type ChangePlan = {
  summary: string
  ops: PlanOp[]
  brand: BrandPatch[]
  /** Related places Ollie checked and what it found ("FAQ 'Price' also says $19: updated"). */
  impacts: string[]
  /** Things Ollie could not decide; a plan with questions is never auto-applied. */
  questions: string[]
  /** The checks code ran on the plan, for the review screen. */
  checks: { name: string; ok: boolean; detail: string }[]
}

function text(value: unknown, max = 20000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

function list(value: unknown, max = 20): string[] {
  return Array.isArray(value) ? value.map((v) => text(v, 80)).filter(Boolean).slice(0, max) : []
}

/** Brand kit paths a plan may change (the same fields the Brand kit screen shows). */
export const BRAND_PATHS = [
  "identity.name", "identity.tagline", "identity.website", "identity.description",
  "audience",
  "product.title", "product.price", "product.launchDate", "product.offer", "product.ctaLink",
  "voice.tone", "voice.sentenceLength", "voice.maxSentenceWords", "voice.wordsToUse", "voice.wordsToAvoid",
  "visualStyle.colours", "visualStyle.fonts", "visualStyle.notes",
  "examples.facebookPost", "examples.commentReply", "examples.dmReply",
  "identity.logos", "custom", "locked",
] as const

/**
 * Reads Ollie's JSON plan. Unknown ops, ids that are not among the items it
 * was shown, unknown brand paths and empty bodies are dropped and reported as
 * failed checks, never applied.
 */
export function parsePlan(raw: unknown, knownItemIds: readonly string[]): ChangePlan {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const checks: ChangePlan["checks"] = []
  const ops: PlanOp[] = []
  for (const rawOp of Array.isArray(input.ops) ? input.ops : []) {
    const o = rawOp && typeof rawOp === "object" ? (rawOp as Record<string, unknown>) : {}
    const reason = text(o.reason, 400)
    if (o.op === "create") {
      const kind = isBrainKind(o.kind) ? o.kind : null
      const title = text(o.title, 200)
      const body = text(o.body, MAX_ITEM_CHARS)
      if (!kind || !title || !body) {
        checks.push({ name: "valid operation", ok: false, detail: `dropped a "create" without kind, title or body (${title || "untitled"})` })
        continue
      }
      ops.push({ op: "create", kind, title, body, tags: list(o.tags), appliesTo: list(o.appliesTo), reason })
    } else if (o.op === "update" || o.op === "archive") {
      const itemId = text(o.itemId, 64)
      if (!knownItemIds.includes(itemId)) {
        checks.push({ name: "valid operation", ok: false, detail: `dropped an "${o.op}" on an item Ollie was not shown (${itemId || "no id"})` })
        continue
      }
      if (o.op === "archive") {
        ops.push({ op: "archive", itemId, reason })
        continue
      }
      const title = text(o.title, 200)
      const body = text(o.body, MAX_ITEM_CHARS)
      if (!title || !body) {
        checks.push({ name: "valid operation", ok: false, detail: `dropped an "update" with an empty title or body (${itemId})` })
        continue
      }
      ops.push({ op: "update", itemId, title, body, tags: list(o.tags), appliesTo: list(o.appliesTo), reason })
    } else {
      checks.push({ name: "valid operation", ok: false, detail: `dropped an unknown operation "${String(o.op)}"` })
    }
  }
  const brand: BrandPatch[] = []
  for (const rawPatch of Array.isArray(input.brand) ? input.brand : []) {
    const p = rawPatch && typeof rawPatch === "object" ? (rawPatch as Record<string, unknown>) : {}
    const path = text(p.path, 80)
    if (!(BRAND_PATHS as readonly string[]).includes(path)) {
      checks.push({ name: "valid brand field", ok: false, detail: `dropped a change to an unknown brand field "${path}"` })
      continue
    }
    brand.push({ path, value: p.value, reason: text(p.reason, 400) })
  }
  return {
    summary: text(input.summary, 600),
    ops,
    brand,
    impacts: Array.isArray(input.impacts) ? input.impacts.map((v) => text(v, 400)).filter(Boolean).slice(0, 30) : [],
    questions: Array.isArray(input.questions) ? input.questions.map((v) => text(v, 400)).filter(Boolean).slice(0, 10) : [],
    checks,
  }
}

const normal = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()

/**
 * Code checks on a plan before anyone sees it:
 * - a new item must not duplicate an existing title (update that item instead);
 * - every old value a brand change replaces must not survive in any item the
 *   plan leaves untouched (e.g. the old price still in an FAQ);
 * - a plan must change something.
 */
export function checkPlan(
  plan: ChangePlan,
  existing: { id: string; title: string; body: string }[],
  oldBrandValues: string[],
): ChangePlan {
  const checks = [...plan.checks]
  const titles = new Map(existing.map((item) => [normal(item.title), item.id]))
  for (const op of plan.ops) {
    if (op.op !== "create") continue
    const dup = titles.get(normal(op.title))
    checks.push(
      dup
        ? { name: "no duplicates", ok: false, detail: `"${op.title}" already exists (${dup}); update it instead of adding a copy` }
        : { name: "no duplicates", ok: true, detail: `"${op.title}" is new` },
    )
  }
  // Items the plan rewrites or archives are Ollie's deliberate wording ("$24, $19 until January").
  const touched = new Set(plan.ops.flatMap((op) => (op.op === "create" ? [] : [op.itemId])))
  for (const old of [...new Set(oldBrandValues.map((v) => v.trim()))].filter((v) => v.length >= 3)) {
    const stale = existing.filter((item) => !touched.has(item.id) && item.body.toLowerCase().includes(old.toLowerCase()))
    checks.push(
      stale.length > 0
        ? { name: "nothing left behind", ok: false, detail: `"${old}" is still in: ${stale.map((s) => s.title).join(", ")}` }
        : { name: "nothing left behind", ok: true, detail: `no item still says "${old}"` },
    )
  }
  if (plan.ops.length === 0 && plan.brand.length === 0) {
    checks.push({ name: "changes something", ok: false, detail: "the plan changes nothing" })
  }
  return { ...plan, checks }
}

/**
 * Concrete values (prices, percentages, amounts, dates) in an item's old body
 * that its new body no longer states. Ollie then looks for other items that
 * still say them.
 */
export function changedValues(before: string, after: string): string[] {
  const pattern =
    /\$\s?\d[\d,.]*|\b\d[\d,.]*\s?(?:%|usd|vnd|sgd|days?|weeks?|months?)\b|\b\d{1,2}\s(?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s\d{4})?\b/gi
  const found = (text: string) => [...text.matchAll(pattern)].map((m) => m[0].trim().replace(/[.,]$/, ""))
  const next = new Set(found(after).map((v) => v.toLowerCase()))
  return [...new Set(found(before))].filter((v) => !next.has(v.toLowerCase()))
}

/**
 * A plan that only adds or merges lessons, instructions or complaints, with
 * every check passed and no open question: Ollie applies it without asking.
 * Anything touching facts, policies or the brand kit waits for a person.
 */
export function canAutoApply(plan: ChangePlan, kindOf: (itemId: string) => BrainKind | undefined = () => undefined): boolean {
  const learning = (kind: BrainKind | undefined) => kind !== undefined && LEARNING_KINDS.includes(kind)
  return (
    plan.brand.length === 0 &&
    plan.questions.length === 0 &&
    plan.ops.length > 0 &&
    plan.ops.every((op) => (op.op === "create" ? learning(op.kind) : op.op === "update" && learning(kindOf(op.itemId)))) &&
    plan.checks.every((check) => check.ok)
  )
}
