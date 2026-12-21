import type {
  AgentBrainConfig,
  AgentKnowledgeDoc,
  AgentLearnedRule,
  AgentLearningLogEntry,
} from "./agent-studio-types"

export type CompanyBrainFact = {
  id: string
  title: string
  rule: string
}

/** Shared Company Brain baseline policies used for conflict checking and live Test Recall. */
export const COMPANY_BRAIN_FACTS: readonly CompanyBrainFact[] = [
  {
    id: "cb-voice",
    title: "Brand Voice",
    rule: "Write in calm, expert, human prose tailored to practical readers; avoid generic hype or clickbait.",
  },
  {
    id: "cb-claims",
    title: "Compliance & Claims Policy",
    rule: "Never promise guaranteed financial returns or use phrases like guaranteed, 10x, risk-free, or secret formula.",
  },
  {
    id: "cb-approval",
    title: "Publishing Guardrail",
    rule: "External posts, live landing page updates, and direct customer messages require explicit human GO approval.",
  },
]

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "for",
  "with",
  "at",
  "by",
  "is",
  "are",
  "be",
  "as",
  "that",
  "this",
  "it",
  "from",
  "your",
  "our",
  "their",
  "into",
  "about",
])

const PROHIBIT_RE = /\b(never|avoid|ban|banned|do not|don't|dont|forbid|without|no longer|must not)\b/i
const AFFIRM_RE = /\b(always|must|promise|guarantee|guaranteed|use|include|highlight|lead with|emphasize|claim|10x)\b/i

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function tokenizeSignificant(text: string): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
}

export function textSimilarity(a: string, b: string): number {
  const na = normalizeText(a)
  const nb = normalizeText(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  if (na.includes(nb) || nb.includes(na)) {
    const shorter = Math.min(na.length, nb.length)
    const longer = Math.max(na.length, nb.length)
    if (shorter / longer >= 0.7) return 0.9
  }
  const ta = new Set(tokenizeSignificant(a))
  const tb = new Set(tokenizeSignificant(b))
  if (ta.size === 0 || tb.size === 0) return 0
  let overlap = 0
  for (const token of ta) {
    if (tb.has(token)) overlap += 1
  }
  const union = ta.size + tb.size - overlap
  return union > 0 ? overlap / union : 0
}

export function detectDirectiveConflict(a: string, b: string): boolean {
  const aProhibits = PROHIBIT_RE.test(a)
  const bProhibits = PROHIBIT_RE.test(b)
  const aAffirms = AFFIRM_RE.test(a)
  const bAffirms = AFFIRM_RE.test(b)

  const opposingPolarity = (aProhibits && bAffirms && !bProhibits) || (bProhibits && aAffirms && !aProhibits)
  if (!opposingPolarity) return false

  const ta = new Set(tokenizeSignificant(a))
  const tb = new Set(tokenizeSignificant(b))
  let shared = 0
  for (const token of ta) {
    if (tb.has(token)) shared += 1
  }
  return shared >= 2
}

export type IncomingBrainItem =
  | {
      id: string
      kind: "rule"
      text: string
      source: string
    }
  | {
      id: string
      kind: "file"
      title: string
      docKind: AgentKnowledgeDoc["kind"]
      summary: string
      content: string
      source: string
    }

export type ImportResolution = "add" | "skip" | "merge" | "keep_existing" | "replace"

export type BrainImportPreviewItem = {
  item: IncomingBrainItem
  status: "new" | "duplicate" | "conflict"
  existingId?: string
  existingLabel?: string
  existingText?: string
  reason?: string
  resolution: ImportResolution
}

export function analyzeBrainImport(
  brain: AgentBrainConfig,
  incoming: readonly IncomingBrainItem[],
): BrainImportPreviewItem[] {
  return incoming.map((item) => {
    if (item.kind === "file") {
      const sameTitle = brain.knowledge.find(
        (doc) => normalizeText(doc.title) === normalizeText(item.title),
      )
      if (sameTitle) {
        return {
          item,
          status: "duplicate",
          existingId: sameTitle.id,
          existingLabel: `File · ${sameTitle.title}`,
          existingText: sameTitle.summary,
          reason: "A reference file with the same name is already attached.",
          resolution: "skip",
        }
      }

      const conflictingRule = brain.learnedMemory.find(
        (rule) => (rule.enabled ?? true) && detectDirectiveConflict(rule.rule, `${item.summary} ${item.content}`),
      )
      if (conflictingRule) {
        return {
          item,
          status: "conflict",
          existingId: conflictingRule.id,
          existingLabel: conflictingRule.pinned ? "Memory · Always apply" : "Memory",
          existingText: conflictingRule.rule,
          reason: "Incoming file guidance conflicts with an existing memory rule.",
          resolution: "keep_existing",
        }
      }

      return { item, status: "new", resolution: "add" }
    }

    // Incoming rule: check duplicate against learnedMemory first
    for (const rule of brain.learnedMemory) {
      if (textSimilarity(rule.rule, item.text) >= 0.72) {
        return {
          item,
          status: "duplicate",
          existingId: rule.id,
          existingLabel: rule.pinned ? "Memory · Always apply" : "Memory",
          existingText: rule.rule,
          reason: "Matches an existing rule in Agent Memory.",
          resolution: "skip",
        }
      }
    }

    // Check conflicts against Agent learnedMemory
    for (const rule of brain.learnedMemory) {
      if ((rule.enabled ?? true) && detectDirectiveConflict(rule.rule, item.text)) {
        return {
          item,
          status: "conflict",
          existingId: rule.id,
          existingLabel: rule.pinned ? "Memory · Always apply" : "Memory",
          existingText: rule.rule,
          reason: "Contradicts an active rule in Agent Memory.",
          resolution: "keep_existing",
        }
      }
    }

    // Check conflicts against Company Brain when connected
    if (brain.useCompanyBrain) {
      for (const fact of COMPANY_BRAIN_FACTS) {
        if (detectDirectiveConflict(fact.rule, item.text)) {
          return {
            item,
            status: "conflict",
            existingId: fact.id,
            existingLabel: `Company Brain · ${fact.title}`,
            existingText: fact.rule,
            reason: "Conflicts with a shared Company Brain policy.",
            resolution: "keep_existing",
          }
        }
      }
    }

    return { item, status: "new", resolution: "add" }
  })
}

export function applyBrainImport(
  brain: AgentBrainConfig,
  previewItems: readonly BrainImportPreviewItem[],
): AgentBrainConfig {
  const now = new Date().toISOString()
  let nextKnowledge = [...brain.knowledge]
  let nextMemory = [...brain.learnedMemory]
  let addedCount = 0
  let replacedCount = 0
  let mergedCount = 0

  for (const entry of previewItems) {
    if (entry.resolution === "skip" || entry.resolution === "keep_existing") continue

    if (entry.item.kind === "file") {
      const doc: AgentKnowledgeDoc = {
        id: entry.item.id,
        title: entry.item.title,
        kind: entry.item.docKind,
        summary: entry.item.summary,
        content: entry.item.content,
        source: entry.item.source,
        updatedAt: now,
      }
      if (entry.resolution === "replace" && entry.existingId) {
        nextKnowledge = nextKnowledge.map((k) => (k.id === entry.existingId ? { ...doc, id: k.id } : k))
        replacedCount += 1
      } else {
        nextKnowledge = [doc, ...nextKnowledge]
        addedCount += 1
      }
      continue
    }

    const incomingRule = entry.item
    if (entry.resolution === "merge" && entry.existingId) {
      nextMemory = nextMemory.map((r) =>
        r.id === entry.existingId
          ? { ...r, reinforcedCount: (r.reinforcedCount ?? 1) + 1 }
          : r,
      )
      mergedCount += 1
    } else if (entry.resolution === "replace" && entry.existingId) {
      const isExistingRule = nextMemory.some((r) => r.id === entry.existingId)
      if (isExistingRule) {
        nextMemory = nextMemory.map((r) =>
          r.id === entry.existingId
            ? { ...r, rule: incomingRule.text, source: incomingRule.source, learnedAt: now }
            : r,
        )
        replacedCount += 1
      } else {
        nextMemory = [
          {
            id: incomingRule.id,
            rule: incomingRule.text,
            source: incomingRule.source,
            learnedAt: now,
            pinned: false,
            enabled: true,
            origin: "manual",
            reinforcedCount: 1,
          },
          ...nextMemory,
        ]
        addedCount += 1
      }
    } else {
      nextMemory = [
        {
          id: incomingRule.id,
          rule: incomingRule.text,
          source: incomingRule.source,
          learnedAt: now,
          pinned: false,
          enabled: true,
          origin: "manual",
          reinforcedCount: 1,
        },
        ...nextMemory,
      ]
      addedCount += 1
    }
  }

  const totalChanged = addedCount + replacedCount + mergedCount
  if (totalChanged === 0) return brain

  const parts: string[] = []
  if (addedCount > 0) parts.push(`added ${addedCount}`)
  if (replacedCount > 0) parts.push(`replaced ${replacedCount}`)
  if (mergedCount > 0) parts.push(`merged ${mergedCount}`)

  const logEntry: AgentLearningLogEntry = {
    id: `log-import-${Date.now()}`,
    action: "updated",
    summary: `Imported into Brain (${parts.join(", ")}).`,
    at: now,
    actor: "Manual import",
  }

  return {
    ...brain,
    knowledge: nextKnowledge,
    learnedMemory: nextMemory,
    learningLog: [logEntry, ...brain.learningLog],
    lastIndexedAt: now,
  }
}

export type DuplicateRuleCluster = {
  keep: AgentLearnedRule
  duplicates: AgentLearnedRule[]
  combinedCount: number
}

export type ContradictionPair = {
  ruleA: AgentLearnedRule
  ruleB: AgentLearnedRule
}

export type BrainCompactPlan = {
  duplicateClusters: DuplicateRuleCluster[]
  duplicateRemoveCount: number
  staleRules: AgentLearnedRule[]
  contradictions: ContradictionPair[]
}

export type BrainCompactOptions = {
  mergeDuplicates: boolean
  archiveStale: boolean
  flagContradictions: boolean
  reindex: boolean
}

/**
 * Computes a dry-run maintenance plan for Compact Brain.
 * Pinned ("Always apply") rules are strictly protected from stale archiving.
 */
export function computeBrainCompactPlan(brain: AgentBrainConfig): BrainCompactPlan {
  const duplicateClusters: DuplicateRuleCluster[] = []
  const consumed = new Set<string>()

  for (let i = 0; i < brain.learnedMemory.length; i++) {
    const base = brain.learnedMemory[i]!
    if (consumed.has(base.id)) continue

    const matches: AgentLearnedRule[] = []
    for (let j = i + 1; j < brain.learnedMemory.length; j++) {
      const candidate = brain.learnedMemory[j]!
      if (consumed.has(candidate.id)) continue
      if (textSimilarity(base.rule, candidate.rule) >= 0.65) {
        matches.push(candidate)
        consumed.add(candidate.id)
      }
    }

    if (matches.length > 0) {
      consumed.add(base.id)
      // Prefer keeping pinned or higher-reinforced rule
      const group = [base, ...matches].sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1
        return (b.reinforcedCount ?? 1) - (a.reinforcedCount ?? 1)
      })
      const keep = group[0]!
      const duplicates = group.slice(1)
      const combinedCount = group.reduce((sum, r) => sum + (r.reinforcedCount ?? 1), 0)
      duplicateClusters.push({ keep, duplicates, combinedCount })
    }
  }

  const duplicateIds = new Set(duplicateClusters.flatMap((c) => c.duplicates.map((d) => d.id)))

  // Stale rules: 0 hits (reinforcedCount === 0) and NOT pinned.
  const staleRules = brain.learnedMemory.filter(
    (r) => !duplicateIds.has(r.id) && !r.pinned && (r.reinforcedCount ?? 1) === 0,
  )

  const contradictions: ContradictionPair[] = []
  for (let i = 0; i < brain.learnedMemory.length; i++) {
    const a = brain.learnedMemory[i]!
    if (!(a.enabled ?? true)) continue
    for (let j = i + 1; j < brain.learnedMemory.length; j++) {
      const b = brain.learnedMemory[j]!
      if (!(b.enabled ?? true)) continue
      if (detectDirectiveConflict(a.rule, b.rule)) {
        contradictions.push({ ruleA: a, ruleB: b })
      }
    }
  }

  return {
    duplicateClusters,
    duplicateRemoveCount: duplicateIds.size,
    staleRules,
    contradictions,
  }
}

export function applyBrainCompact(
  brain: AgentBrainConfig,
  options: BrainCompactOptions,
): AgentBrainConfig {
  const plan = computeBrainCompactPlan(brain)
  const now = new Date().toISOString()

  const snapshot = {
    knowledge: brain.knowledge.map((d) => ({ ...d })),
    learnedMemory: brain.learnedMemory.map((r) => ({ ...r })),
    pendingLessons: brain.pendingLessons.map((p) => ({ ...p })),
    lastIndexedAt: brain.lastIndexedAt,
  }

  let nextMemory = brain.learnedMemory.map((r) => ({ ...r }))
  const nextPending = brain.pendingLessons.map((p) => ({ ...p }))
  const summaryParts: string[] = []

  if (options.mergeDuplicates && plan.duplicateClusters.length > 0) {
    const removeIds = new Set<string>()
    const countBoost = new Map<string, number>()
    for (const cluster of plan.duplicateClusters) {
      countBoost.set(cluster.keep.id, cluster.combinedCount)
      for (const dup of cluster.duplicates) removeIds.add(dup.id)
    }
    nextMemory = nextMemory
      .filter((r) => !removeIds.has(r.id))
      .map((r) => (countBoost.has(r.id) ? { ...r, reinforcedCount: countBoost.get(r.id)! } : r))
    summaryParts.push(`merged ${removeIds.size} duplicate${removeIds.size === 1 ? "" : "s"}`)
  }

  if (options.archiveStale && plan.staleRules.length > 0) {
    // Re-check pinned protection defensively
    const staleIds = new Set(plan.staleRules.filter((r) => !r.pinned).map((r) => r.id))
    nextMemory = nextMemory.filter((r) => !staleIds.has(r.id))
    summaryParts.push(`archived ${staleIds.size} stale rule${staleIds.size === 1 ? "" : "s"}`)
  }

  if (options.flagContradictions && plan.contradictions.length > 0) {
    summaryParts.push(
      `flagged ${plan.contradictions.length} contradiction${plan.contradictions.length === 1 ? "" : "s"}`,
    )
  }

  if (options.reindex) {
    summaryParts.push("re-indexed knowledge")
  }

  if (summaryParts.length === 0) return brain

  const logEntry: AgentLearningLogEntry = {
    id: `log-compact-${Date.now()}`,
    action: "compacted",
    summary: `Compacted brain: ${summaryParts.join(", ")}.`,
    at: now,
    actor: "Compact brain",
    snapshot,
  }

  return {
    ...brain,
    learnedMemory: nextMemory,
    pendingLessons: nextPending,
    learningLog: [logEntry, ...brain.learningLog],
    lastIndexedAt: options.reindex ? now : brain.lastIndexedAt,
  }
}

export function undoBrainLogEntry(brain: AgentBrainConfig, logId: string): AgentBrainConfig {
  const entry = brain.learningLog.find((l) => l.id === logId)
  if (!entry) return brain

  const now = new Date().toISOString()

  if (entry.snapshot) {
    return {
      ...brain,
      knowledge: entry.snapshot.knowledge.map((d) => ({ ...d })),
      learnedMemory: entry.snapshot.learnedMemory.map((r) => ({ ...r })),
      pendingLessons: entry.snapshot.pendingLessons.map((p) => ({ ...p })),
      lastIndexedAt: entry.snapshot.lastIndexedAt,
      learningLog: [
        {
          id: `log-restore-${Date.now()}`,
          action: "updated",
          summary: `Restored Brain snapshot from before "${entry.summary}"`,
          at: now,
          actor: "Undo compact",
        },
        ...brain.learningLog.map((l) => (l.id === logId ? { ...l, snapshot: undefined } : l)),
      ],
    }
  }

  if (entry.undoRuleId) {
    const removed = brain.learnedMemory.find((r) => r.id === entry.undoRuleId)
    return {
      ...brain,
      learnedMemory: brain.learnedMemory.filter((r) => r.id !== entry.undoRuleId),
      learningLog: [
        {
          id: `log-undo-${Date.now()}`,
          action: "rejected",
          summary: removed
            ? `Reverted auto-learned rule: "${removed.rule.slice(0, 72)}"`
            : "Reverted auto-learned rule.",
          at: now,
          actor: "Undo",
        },
        ...brain.learningLog.map((l) => (l.id === logId ? { ...l, undoRuleId: undefined } : l)),
      ],
    }
  }

  return brain
}

export type BrainRecallHit = {
  id: string
  sourceLabel: string
  excerpt: string
  score: number
  pinned: boolean
}

export function runBrainRecall(
  brain: AgentBrainConfig,
  query: string,
): BrainRecallHit[] {
  const qTokens = tokenizeSignificant(query)
  const hits: BrainRecallHit[] = []

  // Pinned enabled rules always apply
  for (const rule of brain.learnedMemory) {
    if (!(rule.enabled ?? true)) continue
    const rTokens = new Set(tokenizeSignificant(rule.rule))
    let matches = 0
    for (const token of qTokens) {
      if (rTokens.has(token)) matches += 1
    }
    if (rule.pinned || matches > 0) {
      hits.push({
        id: `mem-${rule.id}`,
        sourceLabel: rule.pinned ? "Memory · Always apply" : "Memory · On relevant tasks",
        excerpt: rule.rule,
        score: (rule.pinned ? 100 : 0) + matches * 15 + (rule.reinforcedCount ?? 1),
        pinned: Boolean(rule.pinned),
      })
    }
  }

  if (brain.useCompanyBrain) {
    for (const fact of COMPANY_BRAIN_FACTS) {
      const fTokens = new Set(tokenizeSignificant(`${fact.title} ${fact.rule}`))
      let matches = 0
      for (const token of qTokens) {
        if (fTokens.has(token)) matches += 1
      }
      if (matches > 0 || qTokens.length === 0) {
        hits.push({
          id: `cb-${fact.id}`,
          sourceLabel: `Company Brain · ${fact.title}`,
          excerpt: fact.rule,
          score: 40 + matches * 15,
          pinned: false,
        })
      }
    }
  }

  for (const doc of brain.knowledge) {
    const dTokens = new Set(tokenizeSignificant(`${doc.title} ${doc.summary} ${doc.content ?? ""}`))
    let matches = 0
    for (const token of qTokens) {
      if (dTokens.has(token)) matches += 1
    }
    if (matches > 0) {
      hits.push({
        id: `doc-${doc.id}`,
        sourceLabel: `File · ${doc.title}`,
        excerpt: doc.summary,
        score: 20 + matches * 20,
        pinned: false,
      })
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, 6)
}
