import type {
  AgentChannelBinding,
  AgentGuardrailsConfig,
  AgentStudioModelRef,
  AgentVersionConfig,
} from "./agent-studio-types"

export type DiffLine = {
  type: "same" | "add" | "remove"
  text: string
  oldLine?: number
  newLine?: number
}

export type ToolDiffItem = {
  id: string
  kind: "added" | "removed" | "permission"
  before?: string
  after?: string
}

export type SkillDiffItem = {
  id: string
  kind: "added" | "removed" | "toggled"
  before?: string
  after?: string
}

export type ChannelDiffItem = {
  kind: AgentChannelBinding["kind"]
  summary: string
}

export type AgentConfigDiff = {
  hasChanges: boolean
  descriptionChanged: boolean
  baseDescription: string
  targetDescription: string
  modelChanged: boolean
  baseModelLabel: string
  targetModelLabel: string
  guardrailsChanged: boolean
  baseGuardrails: AgentGuardrailsConfig
  targetGuardrails: AgentGuardrailsConfig
  instructionsChanged: boolean
  instructionLines: DiffLine[]
  addedLines: number
  removedLines: number
  brainChanged: boolean
  brainChanges: string[]
  toolsChanged: boolean
  toolChanges: ToolDiffItem[]
  skillsChanged: boolean
  skillChanges: SkillDiffItem[]
  channelsChanged: boolean
  channelChanges: ChannelDiffItem[]
}

export const STUDIO_MODEL_OPTIONS: ReadonlyArray<{
  key: string
  label: string
  shortLabel: string
  provider: string
  ref: AgentStudioModelRef
}> = [
  {
    key: "default",
    label: "Workspace Default · DeepSeek V4.1",
    shortLabel: "Workspace Default",
    provider: "Managed",
    ref: null,
  },
  {
    key: "deepseek-v4.1-flash:1",
    label: "DeepSeek V4.1 · v1 (Registry)",
    shortLabel: "DeepSeek V4.1 · v1",
    provider: "DeepSeek",
    ref: { kind: "model", id: "deepseek-v4.1-flash", version: 1 },
  },
  {
    key: "muse/muse-2.5-creative:1",
    label: "Muse · Muse 2.5 Creative",
    shortLabel: "Muse 2.5 Creative",
    provider: "Muse",
    ref: { kind: "model", id: "muse/muse-2.5-creative", version: 1 },
  },
  {
    key: "anthropic/claude-sonnet-4-5:1",
    label: "Anthropic · Claude Sonnet 4.5",
    shortLabel: "Claude Sonnet 4.5",
    provider: "Anthropic",
    ref: { kind: "model", id: "anthropic/claude-sonnet-4-5", version: 1 },
  },
  {
    key: "anthropic/claude-opus-4-5:1",
    label: "Anthropic · Claude Opus 4.5",
    shortLabel: "Claude Opus 4.5",
    provider: "Anthropic",
    ref: { kind: "model", id: "anthropic/claude-opus-4-5", version: 1 },
  },
  {
    key: "openai/gpt-5:1",
    label: "OpenAI · GPT-5",
    shortLabel: "GPT-5",
    provider: "OpenAI",
    ref: { kind: "model", id: "openai/gpt-5", version: 1 },
  },
  {
    key: "openai/gpt-4.1:1",
    label: "OpenAI · GPT-4.1",
    shortLabel: "GPT-4.1",
    provider: "OpenAI",
    ref: { kind: "model", id: "openai/gpt-4.1", version: 1 },
  },
  {
    key: "google/gemini-2.5-pro:1",
    label: "Google · Gemini 2.5 Pro",
    shortLabel: "Gemini 2.5 Pro",
    provider: "Google",
    ref: { kind: "model", id: "google/gemini-2.5-pro", version: 1 },
  },
  {
    key: "xai/grok-3:1",
    label: "xAI · Grok 3",
    shortLabel: "Grok 3",
    provider: "xAI",
    ref: { kind: "model", id: "xai/grok-3", version: 1 },
  },
  {
    key: "openrouter/auto:1",
    label: "OpenRouter · Auto Router",
    shortLabel: "OpenRouter Auto",
    provider: "OpenRouter",
    ref: { kind: "model", id: "openrouter/auto", version: 1 },
  },
]

export function modelRefToKey(model: AgentStudioModelRef): string {
  if (!model) return "default"
  return `${model.id}:${model.version}`
}

export function keyToModelRef(key: string): AgentStudioModelRef {
  const known = STUDIO_MODEL_OPTIONS.find((opt) => opt.key === key)
  if (known) return known.ref ? { ...known.ref } : null
  if (!key || key === "default") return null
  const [id, rawVersion] = key.split(":")
  const version = Number(rawVersion)
  if (!id || !Number.isInteger(version) || version < 1) return null
  return { kind: "model", id, version }
}

export function formatModelLabel(model: AgentStudioModelRef, compact = false): string {
  const key = modelRefToKey(model)
  const known = STUDIO_MODEL_OPTIONS.find((opt) => opt.key === key)
  if (known) return compact ? known.shortLabel : known.label
  if (!model) return compact ? "Workspace Default" : "Workspace Default (DeepSeek V4.1 Flash)"
  return `${model.id} · v${model.version}`
}

export function areModelRefsEqual(a: AgentStudioModelRef, b: AgentStudioModelRef): boolean {
  if (a === null && b === null) return true
  if (a === null || b === null) return false
  return a.kind === b.kind && a.id === b.id && a.version === b.version
}

export function areOverviewConfigsEqual(a: AgentVersionConfig, b: AgentVersionConfig): boolean {
  return (
    a.description === b.description &&
    a.instructions === b.instructions &&
    areModelRefsEqual(a.model, b.model) &&
    a.guardrails.maxConcurrentRuns === b.guardrails.maxConcurrentRuns &&
    a.guardrails.budgetPerDayUsd === b.guardrails.budgetPerDayUsd
  )
}

export function areVersionConfigsEqual(a: AgentVersionConfig, b: AgentVersionConfig): boolean {
  if (!areOverviewConfigsEqual(a, b)) return false
  if (a.tools.length !== b.tools.length) return false
  for (let i = 0; i < a.tools.length; i++) {
    if (a.tools[i]?.id !== b.tools[i]?.id || a.tools[i]?.permission !== b.tools[i]?.permission) {
      return false
    }
  }
  if (a.skills.length !== b.skills.length) return false
  for (let i = 0; i < a.skills.length; i++) {
    if (
      a.skills[i]?.id !== b.skills[i]?.id ||
      a.skills[i]?.version !== b.skills[i]?.version ||
      a.skills[i]?.enabled !== b.skills[i]?.enabled
    ) {
      return false
    }
  }
  if (JSON.stringify(a.channels ?? []) !== JSON.stringify(b.channels ?? [])) return false
  return JSON.stringify(a.brain) === JSON.stringify(b.brain)
}

/**
 * Clean line-by-line diff using LCS dynamic programming with a bounded-matrix safeguard.
 */
export function computeLineDiff(before: string, after: string): DiffLine[] {
  if (before === after) {
    if (!before) return []
    return before.split("\n").map((text, idx) => ({
      type: "same",
      text,
      oldLine: idx + 1,
      newLine: idx + 1,
    }))
  }

  const oldLines = before === "" ? [] : before.split("\n")
  const newLines = after === "" ? [] : after.split("\n")
  const m = oldLines.length
  const n = newLines.length

  // Trim identical prefix and suffix to keep LCS matrix small and fast.
  let prefix = 0
  while (prefix < m && prefix < n && oldLines[prefix] === newLines[prefix]) {
    prefix += 1
  }
  let suffix = 0
  while (
    suffix < m - prefix &&
    suffix < n - prefix &&
    oldLines[m - 1 - suffix] === newLines[n - 1 - suffix]
  ) {
    suffix += 1
  }

  const out: DiffLine[] = []
  for (let i = 0; i < prefix; i++) {
    out.push({ type: "same", text: oldLines[i]!, oldLine: i + 1, newLine: i + 1 })
  }

  const midOld = oldLines.slice(prefix, m - suffix)
  const midNew = newLines.slice(prefix, n - suffix)
  const om = midOld.length
  const on = midNew.length

  if (om * on > 250_000) {
    for (let i = 0; i < om; i++) {
      out.push({ type: "remove", text: midOld[i]!, oldLine: prefix + i + 1 })
    }
    for (let j = 0; j < on; j++) {
      out.push({ type: "add", text: midNew[j]!, newLine: prefix + j + 1 })
    }
  } else {
    const dp = new Uint32Array((om + 1) * (on + 1))
    const stride = on + 1
    for (let i = om - 1; i >= 0; i--) {
      for (let j = on - 1; j >= 0; j--) {
        if (midOld[i] === midNew[j]) {
          dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)]! + 1
        } else {
          const down = dp[(i + 1) * stride + j]!
          const right = dp[i * stride + (j + 1)]!
          dp[i * stride + j] = down >= right ? down : right
        }
      }
    }

    let i = 0
    let j = 0
    while (i < om && j < on) {
      if (midOld[i] === midNew[j]) {
        out.push({
          type: "same",
          text: midOld[i]!,
          oldLine: prefix + i + 1,
          newLine: prefix + j + 1,
        })
        i += 1
        j += 1
      } else if (dp[(i + 1) * stride + j]! >= dp[i * stride + (j + 1)]!) {
        out.push({ type: "remove", text: midOld[i]!, oldLine: prefix + i + 1 })
        i += 1
      } else {
        out.push({ type: "add", text: midNew[j]!, newLine: prefix + j + 1 })
        j += 1
      }
    }
    while (i < om) {
      out.push({ type: "remove", text: midOld[i]!, oldLine: prefix + i + 1 })
      i += 1
    }
    while (j < on) {
      out.push({ type: "add", text: midNew[j]!, newLine: prefix + j + 1 })
      j += 1
    }
  }

  for (let k = 0; k < suffix; k++) {
    const oldIdx = m - suffix + k
    const newIdx = n - suffix + k
    out.push({
      type: "same",
      text: oldLines[oldIdx]!,
      oldLine: oldIdx + 1,
      newLine: newIdx + 1,
    })
  }

  return out
}

export function computeConfigDiff(
  base: AgentVersionConfig | null,
  target: AgentVersionConfig,
): AgentConfigDiff {
  const baseDescription = base?.description ?? ""
  const baseInstructions = base?.instructions ?? ""
  const baseModel = base?.model ?? null
  const baseGuardrails = base?.guardrails ?? { maxConcurrentRuns: 5, budgetPerDayUsd: 10 }

  const descriptionChanged = baseDescription !== target.description
  const modelChanged = !areModelRefsEqual(baseModel, target.model)
  const guardrailsChanged =
    baseGuardrails.maxConcurrentRuns !== target.guardrails.maxConcurrentRuns ||
    baseGuardrails.budgetPerDayUsd !== target.guardrails.budgetPerDayUsd
  const instructionsChanged = baseInstructions !== target.instructions
  const instructionLines = instructionsChanged ? computeLineDiff(baseInstructions, target.instructions) : []

  let addedLines = 0
  let removedLines = 0
  for (const line of instructionLines) {
    if (line.type === "add") addedLines += 1
    else if (line.type === "remove") removedLines += 1
  }

  // Brain diff summary
  const brainChanges: string[] = []
  if (base) {
    if (base.brain.useCompanyBrain !== target.brain.useCompanyBrain) {
      brainChanges.push(
        `Company Brain: ${base.brain.useCompanyBrain ? "Connected" : "Disconnected"} -> ${target.brain.useCompanyBrain ? "Connected" : "Disconnected"}`,
      )
    }
    if (base.brain.learningMode !== target.brain.learningMode) {
      const label = (m: string) => (m === "paused" ? "Paused" : "Daily digest")
      brainChanges.push(`Learning mode: ${label(base.brain.learningMode)} -> ${label(target.brain.learningMode)}`)
    }
    const baseRuleIds = new Map(base.brain.learnedMemory.map((r) => [r.id, r]))
    const targetRuleIds = new Map(target.brain.learnedMemory.map((r) => [r.id, r]))
    let addedRules = 0
    let removedRules = 0
    let modifiedRules = 0
    for (const [id, rule] of targetRuleIds) {
      const prev = baseRuleIds.get(id)
      if (!prev) addedRules += 1
      else if (
        prev.rule !== rule.rule ||
        Boolean(prev.pinned) !== Boolean(rule.pinned) ||
        (prev.enabled ?? true) !== (rule.enabled ?? true) ||
        (prev.visibility ?? "internal") !== (rule.visibility ?? "internal") ||
        prev.channelTarget !== rule.channelTarget
      ) {
        modifiedRules += 1
      }
    }
    for (const id of baseRuleIds.keys()) {
      if (!targetRuleIds.has(id)) removedRules += 1
    }
    if (addedRules > 0) brainChanges.push(`+${addedRules} memory ${addedRules === 1 ? "rule" : "rules"}`)
    if (removedRules > 0) brainChanges.push(`-${removedRules} memory ${removedRules === 1 ? "rule" : "rules"}`)
    if (modifiedRules > 0) brainChanges.push(`~${modifiedRules} memory ${modifiedRules === 1 ? "rule" : "rules"} updated`)

    const baseDocMap = new Map(base.brain.knowledge.map((d) => [d.id, d]))
    const targetDocMap = new Map(target.brain.knowledge.map((d) => [d.id, d]))
    const addedDocs = target.brain.knowledge.filter((d) => !baseDocMap.has(d.id)).length
    const removedDocs = base.brain.knowledge.filter((d) => !targetDocMap.has(d.id)).length
    let updatedDocs = 0
    for (const [id, doc] of targetDocMap) {
      const prev = baseDocMap.get(id)
      if (
        prev &&
        ((prev.visibility ?? "internal") !== (doc.visibility ?? "internal") ||
          prev.channelTarget !== doc.channelTarget)
      ) {
        updatedDocs += 1
      }
    }
    if (addedDocs > 0) brainChanges.push(`+${addedDocs} reference ${addedDocs === 1 ? "file" : "files"}`)
    if (removedDocs > 0) brainChanges.push(`-${removedDocs} reference ${removedDocs === 1 ? "file" : "files"}`)
    if (updatedDocs > 0) brainChanges.push(`~${updatedDocs} file visibility updated`)

    if (base.brain.pendingLessons.length !== target.brain.pendingLessons.length) {
      const delta = base.brain.pendingLessons.length - target.brain.pendingLessons.length
      if (delta > 0) {
        brainChanges.push(`Reviewed ${delta} pending ${delta === 1 ? "lesson" : "lessons"}`)
      }
    }
    if (brainChanges.length === 0 && base.brain.lastIndexedAt !== target.brain.lastIndexedAt) {
      brainChanges.push("Re-indexed Brain knowledge")
    }
  }
  const brainChanged = brainChanges.length > 0

  // Tools diff
  const toolChanges: ToolDiffItem[] = []
  if (base) {
    const baseTools = new Map(base.tools.map((t) => [t.id, t.permission]))
    const targetTools = new Map(target.tools.map((t) => [t.id, t.permission]))
    for (const [id, perm] of targetTools) {
      const prev = baseTools.get(id)
      if (!prev) toolChanges.push({ id, kind: "added", after: perm })
      else if (prev !== perm) toolChanges.push({ id, kind: "permission", before: prev, after: perm })
    }
    for (const [id, perm] of baseTools) {
      if (!targetTools.has(id)) toolChanges.push({ id, kind: "removed", before: perm })
    }
  }
  const toolsChanged = toolChanges.length > 0

  // Skills diff
  const skillChanges: SkillDiffItem[] = []
  if (base) {
    const baseSkills = new Map(base.skills.map((s) => [s.id, s.enabled]))
    const targetSkills = new Map(target.skills.map((s) => [s.id, s.enabled]))
    for (const [id, enabled] of targetSkills) {
      const prev = baseSkills.get(id)
      if (prev === undefined) skillChanges.push({ id, kind: "added", after: enabled ? "enabled" : "disabled" })
      else if (prev !== enabled) {
        skillChanges.push({
          id,
          kind: "toggled",
          before: prev ? "enabled" : "disabled",
          after: enabled ? "enabled" : "disabled",
        })
      }
    }
    for (const id of baseSkills.keys()) {
      if (!targetSkills.has(id)) skillChanges.push({ id, kind: "removed" })
    }
  }
  const skillsChanged = skillChanges.length > 0

  // Channels diff (Coco omnichannel bindings)
  const channelChanges: ChannelDiffItem[] = []
  if (base && (base.channels?.length || target.channels?.length)) {
    const baseChannels = new Map((base.channels ?? []).map((c) => [c.kind, c]))
    const targetChannels = new Map((target.channels ?? []).map((c) => [c.kind, c]))
    for (const [kind, nextCh] of targetChannels) {
      const prevCh = baseChannels.get(kind)
      if (!prevCh) {
        channelChanges.push({ kind, summary: `Added ${kind} channel` })
      } else if (JSON.stringify(prevCh) !== JSON.stringify(nextCh)) {
        const changes: string[] = []
        if (prevCh.enabled !== nextCh.enabled) {
          changes.push(nextCh.enabled ? "enabled" : "disabled")
        }
        if (prevCh.replyMode !== nextCh.replyMode) {
          changes.push(`reply mode -> ${nextCh.replyMode}`)
        }
        if (prevCh.handoffToCleo !== nextCh.handoffToCleo) {
          changes.push(nextCh.handoffToCleo ? "Cleo handoff on" : "Cleo handoff off")
        }
        channelChanges.push({
          kind,
          summary: changes.length > 0 ? changes.join(", ") : "updated settings",
        })
      }
    }
  }
  const channelsChanged = channelChanges.length > 0

  return {
    hasChanges:
      descriptionChanged ||
      modelChanged ||
      guardrailsChanged ||
      instructionsChanged ||
      brainChanged ||
      toolsChanged ||
      skillsChanged ||
      channelsChanged,
    descriptionChanged,
    baseDescription,
    targetDescription: target.description,
    modelChanged,
    baseModelLabel: formatModelLabel(baseModel),
    targetModelLabel: formatModelLabel(target.model),
    guardrailsChanged,
    baseGuardrails,
    targetGuardrails: target.guardrails,
    instructionsChanged,
    instructionLines,
    addedLines,
    removedLines,
    brainChanged,
    brainChanges,
    toolsChanged,
    toolChanges,
    skillsChanged,
    skillChanges,
    channelsChanged,
    channelChanges,
  }
}
