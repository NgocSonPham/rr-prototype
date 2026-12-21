import * as React from "react"
import { createSeedWorkflows } from "./seed"
import type {
  PublishWorkflowResult,
  WorkflowConnectorHealth,
  WorkflowDefinition,
  WorkflowDryRunOptions,
  WorkflowDryRunResult,
  WorkflowDryRunStepResult,
  WorkflowDraftPatch,
  WorkflowStep,
  WorkflowStepKind,
  WorkflowTriggerBinding,
  WorkflowValidationResult,
  WorkflowsState,
  CreateWorkflowInput,
} from "./types"

export const WORKFLOWS_STORAGE_PREFIX = "rr.workflows.v1."

/** Canonical published Company agents used by default for publish validation. */
export const DEFAULT_PUBLISHED_AGENT_IDS: readonly string[] = [
  "chief",
  "ollie",
  "scout",
  "inky",
  "bea",
  "zip",
  "coco",
  "cleo",
]

export const MAX_WORKFLOW_STEPS = 50
export const MAX_WORKFLOW_DESCRIPTION_CHARS = 1024
export const MAX_STEP_NAME_CHARS = 200

const EMPTY_WORKFLOWS_STATE: WorkflowsState = { workflows: [] }

const memoryStorage = new Map<string, string>()
const cache = new Map<string, WorkflowsState>()
const listeners = new Map<string, Set<() => void>>()
const knownOrgs = new Set<string>()
let dryRunCounter = 0

function storageKey(orgSlug: string): string {
  return `${WORKFLOWS_STORAGE_PREFIX}${orgSlug}`
}

function readStorage(key: string): string | null {
  if (typeof window !== "undefined") {
    try {
      const value = window.localStorage.getItem(key)
      if (value !== null) return value
    } catch {
      // Ignore privacy/quota errors and fall back to memory.
    }
  }
  return memoryStorage.get(key) ?? null
}

function writeStorage(key: string, value: string): void {
  memoryStorage.set(key, value)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // Ignore quota/privacy errors; memory keeps the store functional.
    }
  }
}

function removeStorage(key: string): void {
  memoryStorage.delete(key)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore.
    }
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function toIso(value: Date | number | string = new Date()): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "number") return new Date(value).toISOString()
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString()
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "workflow"
  )
}

function uniqueId(prefix: string, taken: Iterable<string>): string {
  const set = taken instanceof Set ? taken : new Set(taken)
  if (!set.has(prefix)) return prefix
  let counter = 2
  while (set.has(`${prefix}-${counter}`)) counter += 1
  return `${prefix}-${counter}`
}

function allWorkflowIds(state: WorkflowsState): Set<string> {
  return new Set(state.workflows.map((workflow) => workflow.id))
}

function cloneWorkflow(workflow: WorkflowDefinition): WorkflowDefinition {
  const copy = clone(workflow)
  return {
    ...copy,
    ownerId: copy.ownerId ?? "sonny",
    ownerName: copy.ownerName ?? "Sonny",
    followers: Array.isArray(copy.followers) ? copy.followers : [],
    notifyOn: {
      completed: copy.notifyOn?.completed ?? true,
      waitingGo: copy.notifyOn?.waitingGo ?? true,
      failed: copy.notifyOn?.failed ?? true,
    },
    outputAssetScope: copy.outputAssetScope === "project" ? "project" : "company",
    runHistory: Array.isArray(copy.runHistory) ? copy.runHistory : [],
  }
}

function cloneState(state: WorkflowsState): WorkflowsState {
  return { workflows: state.workflows.map(cloneWorkflow) }
}

function normalizeStoredState(raw: unknown): WorkflowsState | null {
  if (!raw || typeof raw !== "object") return null
  const rec = raw as Record<string, unknown>
  if (!Array.isArray(rec.workflows)) return null
  return cloneState({ workflows: rec.workflows as WorkflowDefinition[] })
}

export function getWorkflowsState(orgSlug: string): WorkflowsState {
  knownOrgs.add(orgSlug)
  const cached = cache.get(orgSlug)
  if (cached) return cached

  const raw = readStorage(storageKey(orgSlug))
  let loaded: WorkflowsState | null = null
  if (raw) {
    try {
      loaded = normalizeStoredState(JSON.parse(raw) as unknown)
    } catch {
      loaded = null
    }
  }
  const state = loaded ?? { workflows: createSeedWorkflows(orgSlug) }
  cache.set(orgSlug, state)
  return state
}

/** Stable empty snapshot for SSR / hydration. */
export function getServerWorkflowsState(): WorkflowsState {
  return EMPTY_WORKFLOWS_STATE
}

export function subscribeWorkflows(orgSlug: string, listener: () => void): () => void {
  knownOrgs.add(orgSlug)
  let set = listeners.get(orgSlug)
  if (!set) {
    set = new Set()
    listeners.set(orgSlug, set)
  }
  set.add(listener)
  return () => {
    const current = listeners.get(orgSlug)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listeners.delete(orgSlug)
  }
}

function commitState(orgSlug: string, next: WorkflowsState): void {
  knownOrgs.add(orgSlug)
  cache.set(orgSlug, next)
  writeStorage(storageKey(orgSlug), JSON.stringify(next))
  const set = listeners.get(orgSlug)
  if (!set) return
  for (const listener of [...set]) {
    try {
      listener()
    } catch {
      // One broken subscriber must not block others.
    }
  }
}

/** useSyncExternalStore-compatible hook (SSR-safe). */
export function useWorkflowsStore(orgSlug: string): WorkflowsState {
  return React.useSyncExternalStore(
    (listener) => subscribeWorkflows(orgSlug, listener),
    () => getWorkflowsState(orgSlug),
    () => getServerWorkflowsState(),
  )
}

export function resetWorkflowsStore(orgSlug?: string): void {
  const targets = orgSlug ? [orgSlug] : [...knownOrgs]
  for (const slug of targets) {
    cache.delete(slug)
    removeStorage(storageKey(slug))
    knownOrgs.delete(slug)
    const set = listeners.get(slug)
    if (set) {
      for (const listener of [...set]) {
        try {
          listener()
        } catch {
          // Ignore subscriber errors during reset.
        }
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Selectors                                                                  */
/* -------------------------------------------------------------------------- */

function effectiveDescription(workflow: WorkflowDefinition): string {
  return workflow.hasDraft ? (workflow.draftDescription ?? workflow.description) : workflow.description
}

function effectiveSteps(workflow: WorkflowDefinition): WorkflowStep[] {
  return workflow.hasDraft
    ? (workflow.draftSteps ?? workflow.publishedSteps)
    : workflow.publishedSteps
}

function referencedConnectorIds(workflow: WorkflowDefinition): string[] {
  const ids = new Set<string>()
  for (const id of workflow.requiredConnectorIds ?? []) if (id) ids.add(id)
  const steps = [
    ...(workflow.publishedSteps ?? []),
    ...(workflow.hasDraft && workflow.draftSteps ? workflow.draftSteps : []),
  ]
  for (const step of steps) {
    if (step.kind === "connector_action" && step.connectorId) ids.add(step.connectorId)
    if (step.kind === "agent" && step.requiredConnectorIds) {
      for (const id of step.requiredConnectorIds) if (id) ids.add(id)
    }
  }
  for (const trigger of workflow.triggers ?? []) {
    if (trigger.connectorId) ids.add(trigger.connectorId)
  }
  return [...ids]
}

export function getWorkflowsForAgent(
  state: WorkflowsState,
  agentId: string,
): WorkflowDefinition[] {
  const clean = agentId.trim()
  if (!clean) return []
  return state.workflows.filter((workflow) => {
    const steps = [
      ...(workflow.publishedSteps ?? []),
      ...(workflow.hasDraft && workflow.draftSteps ? workflow.draftSteps : []),
    ]
    return steps.some((step) => {
      if (step.kind === "agent") return step.agentId === clean
      if (step.kind === "quality_gate") return step.reviewerAgentId === clean
      return false
    })
  })
}

export function getWorkflowConnectorHealth(
  workflow: WorkflowDefinition,
  expiredOrDisconnectedIds: readonly string[],
): WorkflowConnectorHealth {
  const expired = new Set(expiredOrDisconnectedIds)
  const impacted = referencedConnectorIds(workflow).filter((id) => expired.has(id))
  return { healthy: impacted.length === 0, impactedConnectorIds: impacted }
}

export function validateWorkflowForPublish(
  workflow: WorkflowDefinition,
  publishedAgentIds: readonly string[],
): WorkflowValidationResult {
  const errors: string[] = []
  const steps = effectiveSteps(workflow)
  const description = effectiveDescription(workflow)

  if (steps.length < 1) errors.push("A workflow needs at least 1 step before publishing.")
  if (steps.length > MAX_WORKFLOW_STEPS) {
    errors.push(`A workflow can have at most ${MAX_WORKFLOW_STEPS} steps.`)
  }
  if (description.length > MAX_WORKFLOW_DESCRIPTION_CHARS) {
    errors.push(`Description must be ${MAX_WORKFLOW_DESCRIPTION_CHARS} characters or fewer.`)
  }

  const seenStepIds = new Set<string>()
  const publishedAgents = new Set(publishedAgentIds)
  for (const step of steps) {
    if (!step?.id || !step.id.trim()) errors.push("Every step needs an id.")
    else {
      if (seenStepIds.has(step.id)) errors.push(`Duplicate step id: ${step.id}.`)
      seenStepIds.add(step.id)
    }
    const name = typeof step?.name === "string" ? step.name.trim() : ""
    if (!name) errors.push("Every step needs a non-empty name.")
    else if (name.length > MAX_STEP_NAME_CHARS) {
      errors.push(`Step "${step.id}" name must be ${MAX_STEP_NAME_CHARS} characters or fewer.`)
    }

    if (step.kind === "agent") {
      if (!Number.isInteger(step.agentVersion) || step.agentVersion < 1) {
        errors.push(`Agent step "${step.id}" needs a valid pinned version (>= 1).`)
      }
      if (!step.agentId || !publishedAgents.has(step.agentId)) {
        errors.push(`Agent step "${step.id}" references unpublished agent "${step.agentId}".`)
      }
    } else if (step.kind === "quality_gate") {
      if (!Number.isInteger(step.reviewerVersion) || step.reviewerVersion < 1) {
        errors.push(`Quality gate "${step.id}" needs a valid pinned version (>= 1).`)
      }
      if (!step.reviewerAgentId || !publishedAgents.has(step.reviewerAgentId)) {
        errors.push(
          `Quality gate "${step.id}" references unpublished agent "${step.reviewerAgentId}".`,
        )
      }
    } else if (step.kind === "condition") {
      if (!Array.isArray(step.branches) || step.branches.length === 0) {
        errors.push(`Condition step "${step.id}" needs at least one branch.`)
      }
    } else if (step.kind === "human_go") {
      if (!step.checkpointKey?.trim()) {
        errors.push(`Human GO step "${step.id}" needs a checkpoint key.`)
      }
    } else if (step.kind === "connector_action") {
      if (!step.connectorId?.trim() || !step.actionName?.trim()) {
        errors.push(`Connector action "${step.id}" needs a connector and action name.`)
      }
    }
  }

  for (const trigger of workflow.triggers ?? []) {
    if (!Number.isInteger(trigger.pinnedVersion) || trigger.pinnedVersion < 1) {
      errors.push(`Trigger "${trigger.id}" needs a valid pinned version (>= 1).`)
    }
  }

  return { ok: errors.length === 0, errors }
}

/* -------------------------------------------------------------------------- */
/* CRUD & template operations                                                 */
/* -------------------------------------------------------------------------- */

export function createWorkflow(
  orgSlug: string,
  input: CreateWorkflowInput,
): WorkflowDefinition {
  const state = getWorkflowsState(orgSlug)
  const nowIso = toIso()
  const name = input.name.trim()
  const baseSlug = slugify(input.slug || name)
  const takenIds = allWorkflowIds(state)
  const existingSlugs = new Set(state.workflows.map((workflow) => workflow.slug))
  let slug = baseSlug
  let counter = 2
  while (existingSlugs.has(slug) || takenIds.has(`wf-${slug}`)) {
    slug = `${baseSlug}-${counter}`
    counter += 1
  }
  const id = uniqueId(`wf-${slug}`, takenIds)
  const steps = clone(input.steps ?? [])
  const description = input.description ?? ""
  const workflow: WorkflowDefinition = {
    id,
    slug,
    name,
    category: input.category,
    status: input.status ?? "draft",
    description: "",
    currentVersion: 0,
    hasDraft: true,
    draftDescription: description,
    draftSteps: steps,
    publishedSteps: [],
    versions: [],
    triggers: clone(input.triggers ?? []),
    requiredConnectorIds: [...(input.requiredConnectorIds ?? [])],
    ownerId: input.ownerId?.trim() || "sonny",
    ownerName: input.ownerName?.trim() || "Sonny",
    followers: clone(input.followers ?? []),
    notifyOn: {
      completed: input.notifyOn?.completed ?? true,
      waitingGo: input.notifyOn?.waitingGo ?? true,
      failed: input.notifyOn?.failed ?? true,
    },
    outputAssetScope: input.outputAssetScope ?? "company",
    ...(input.showcaseArtifact ? { showcaseArtifact: clone(input.showcaseArtifact) } : {}),
    runHistory: [],
    updatedAt: nowIso,
  }
  commitState(orgSlug, { ...state, workflows: [...state.workflows, workflow] })
  return workflow
}

export function duplicateWorkflow(
  orgSlug: string,
  workflowId: string,
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const source = state.workflows.find((workflow) => workflow.id === workflowId)
  if (!source) return null
  const nowIso = toIso()
  const takenIds = allWorkflowIds(state)
  const existingSlugs = new Set(state.workflows.map((workflow) => workflow.slug))
  let slug = `${source.slug}-copy`
  let counter = 2
  while (existingSlugs.has(slug) || takenIds.has(`wf-${slug}`)) {
    slug = `${source.slug}-copy-${counter}`
    counter += 1
  }
  const id = uniqueId(`wf-${slug}`, takenIds)
  const draftSteps = clone(effectiveSteps(source))
  const draftDescription = effectiveDescription(source)
  const copy: WorkflowDefinition = {
    ...clone(source),
    id,
    slug,
    name: `${source.name} (Copy)`,
    status: "draft",
    description: "",
    currentVersion: 0,
    hasDraft: true,
    draftDescription,
    draftSteps,
    publishedSteps: [],
    versions: [],
    runHistory: [],
    updatedAt: nowIso,
  }
  delete copy.lastRunId
  delete copy.lastRunAt
  commitState(orgSlug, { ...state, workflows: [...state.workflows, copy] })
  return copy
}

export function toggleWorkflowStatus(
  orgSlug: string,
  workflowId: string,
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const nextStatus = workflow.status === "active" ? "paused" : "active"
  const updated: WorkflowDefinition = { ...workflow, status: nextStatus, updatedAt: toIso() }
  commitState(orgSlug, {
    ...state,
    workflows: state.workflows.map((item) => (item.id === workflowId ? updated : item)),
  })
  return updated
}

export function deleteWorkflow(orgSlug: string, workflowId: string): boolean {
  const state = getWorkflowsState(orgSlug)
  if (!state.workflows.some((workflow) => workflow.id === workflowId)) return false
  commitState(orgSlug, {
    ...state,
    workflows: state.workflows.filter((workflow) => workflow.id !== workflowId),
  })
  return true
}

function replaceWorkflow(
  orgSlug: string,
  state: WorkflowsState,
  updated: WorkflowDefinition,
): WorkflowDefinition {
  commitState(orgSlug, {
    ...state,
    workflows: state.workflows.map((workflow) =>
      workflow.id === updated.id ? updated : workflow,
    ),
  })
  return updated
}

/* -------------------------------------------------------------------------- */
/* Draft & publish versioning                                                 */
/* -------------------------------------------------------------------------- */

export function saveWorkflowDraft(
  orgSlug: string,
  workflowId: string,
  patch: WorkflowDraftPatch,
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const baseSteps = workflow.draftSteps ?? workflow.publishedSteps
  const baseDescription = workflow.draftDescription ?? workflow.description
  const nextDraftSteps = patch.steps ? clone(patch.steps) : clone(baseSteps)
  const nextDraftDescription =
    patch.description !== undefined ? patch.description : baseDescription
  const updated: WorkflowDefinition = {
    ...workflow,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.triggers !== undefined ? { triggers: clone(patch.triggers) } : {}),
    ...(patch.requiredConnectorIds !== undefined
      ? { requiredConnectorIds: [...patch.requiredConnectorIds] }
      : {}),
    ...(patch.showcaseArtifact !== undefined
      ? { showcaseArtifact: clone(patch.showcaseArtifact) }
      : {}),
    hasDraft: true,
    draftDescription: nextDraftDescription,
    draftSteps: nextDraftSteps,
    updatedAt: toIso(),
  }
  return replaceWorkflow(orgSlug, state, updated)
}

export function discardWorkflowDraft(
  orgSlug: string,
  workflowId: string,
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const updated: WorkflowDefinition = {
    ...workflow,
    hasDraft: false,
    draftDescription: workflow.description,
    draftSteps: clone(workflow.publishedSteps),
    updatedAt: toIso(),
  }
  return replaceWorkflow(orgSlug, state, updated)
}

export function publishWorkflowVersion(
  orgSlug: string,
  workflowId: string,
  summary?: string,
  publishedAgentIds: readonly string[] = DEFAULT_PUBLISHED_AGENT_IDS,
): PublishWorkflowResult {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return { ok: false, error: "Workflow not found." }

  const steps = clone(effectiveSteps(workflow))
  const description = effectiveDescription(workflow)
  const candidate: WorkflowDefinition = {
    ...workflow,
    description,
    draftDescription: description,
    draftSteps: clone(steps),
    publishedSteps: clone(steps),
    hasDraft: true,
  }
  const validation = validateWorkflowForPublish(candidate, publishedAgentIds)
  if (!validation.ok) {
    return { ok: false, error: validation.errors.join(" ") }
  }

  const nowIso = toIso()
  const version = workflow.currentVersion + 1
  const snapshot = {
    version,
    publishedAt: nowIso,
    summary: summary?.trim() || `Published version ${version}`,
    description,
    steps: clone(steps),
  }
  const updated: WorkflowDefinition = {
    ...workflow,
    description,
    currentVersion: version,
    status: workflow.status === "draft" ? "active" : workflow.status,
    hasDraft: false,
    draftDescription: description,
    draftSteps: clone(steps),
    publishedSteps: clone(steps),
    versions: [...workflow.versions, snapshot],
    updatedAt: nowIso,
  }
  replaceWorkflow(orgSlug, state, updated)
  return { ok: true, version }
}

export function rollbackWorkflowVersion(
  orgSlug: string,
  workflowId: string,
  targetVersion: number,
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const target = workflow.versions.find((snapshot) => snapshot.version === targetVersion)
  if (!target) return null
  const nowIso = toIso()
  const version = workflow.currentVersion + 1
  const steps = clone(target.steps)
  const snapshot = {
    version,
    publishedAt: nowIso,
    summary: `Rolled back to version ${targetVersion}`,
    description: target.description,
    steps: clone(steps),
  }
  const updated: WorkflowDefinition = {
    ...workflow,
    description: target.description,
    currentVersion: version,
    hasDraft: false,
    draftDescription: target.description,
    draftSteps: clone(steps),
    publishedSteps: clone(steps),
    versions: [...workflow.versions, snapshot],
    updatedAt: nowIso,
  }
  return replaceWorkflow(orgSlug, state, updated)
}

/* -------------------------------------------------------------------------- */
/* Step & trigger editing helpers (edit the draft)                            */
/* -------------------------------------------------------------------------- */

function withDraftSteps(
  orgSlug: string,
  workflowId: string,
  mutate: (steps: WorkflowStep[]) => WorkflowStep[],
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const base = clone(workflow.draftSteps ?? workflow.publishedSteps)
  const nextSteps = clone(mutate(base))
  const updated: WorkflowDefinition = {
    ...workflow,
    hasDraft: true,
    draftSteps: nextSteps,
    draftDescription: workflow.draftDescription ?? workflow.description,
    updatedAt: toIso(),
  }
  return replaceWorkflow(orgSlug, state, updated)
}

export function addWorkflowStep(
  orgSlug: string,
  workflowId: string,
  step: WorkflowStep,
  afterStepId?: string,
): WorkflowDefinition | null {
  return withDraftSteps(orgSlug, workflowId, (steps) => {
    const insertAt =
      afterStepId === undefined
        ? steps.length
        : steps.findIndex((item) => item.id === afterStepId) + 1
    const index = insertAt <= 0 ? steps.length : insertAt
    const next = [...steps]
    next.splice(index, 0, clone(step))
    return next
  })
}

export function updateWorkflowStep(
  orgSlug: string,
  workflowId: string,
  stepId: string,
  patch: Partial<WorkflowStep>,
): WorkflowDefinition | null {
  return withDraftSteps(orgSlug, workflowId, (steps) =>
    steps.map((step) => {
      if (step.id !== stepId) return step
      return {
        ...step,
        ...clone(patch),
        id: step.id,
        kind: step.kind,
      } as WorkflowStep
    }),
  )
}

export function removeWorkflowStep(
  orgSlug: string,
  workflowId: string,
  stepId: string,
): WorkflowDefinition | null {
  return withDraftSteps(orgSlug, workflowId, (steps) =>
    steps.filter((step) => step.id !== stepId),
  )
}

export function moveWorkflowStep(
  orgSlug: string,
  workflowId: string,
  stepId: string,
  direction: "up" | "down",
): WorkflowDefinition | null {
  return withDraftSteps(orgSlug, workflowId, (steps) => {
    const index = steps.findIndex((step) => step.id === stepId)
    if (index < 0) return steps
    const targetIndex = direction === "up" ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= steps.length) return steps
    const next = [...steps]
    const [moved] = next.splice(index, 1)
    next.splice(targetIndex, 0, moved)
    return next
  })
}

export function updateTriggerBinding(
  orgSlug: string,
  workflowId: string,
  triggerId: string,
  patch: Partial<WorkflowTriggerBinding>,
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const updated: WorkflowDefinition = {
    ...workflow,
    triggers: workflow.triggers.map((trigger) =>
      trigger.id === triggerId
        ? { ...trigger, ...clone(patch), id: trigger.id }
        : trigger,
    ),
    updatedAt: toIso(),
  }
  return replaceWorkflow(orgSlug, state, updated)
}

export function updateWorkflowFollowers(
  orgSlug: string,
  workflowId: string,
  followers: WorkflowDefinition["followers"],
  notifyOn?: Partial<WorkflowDefinition["notifyOn"]>,
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const updated: WorkflowDefinition = {
    ...workflow,
    followers: clone(followers),
    ...(notifyOn !== undefined
      ? { notifyOn: { ...workflow.notifyOn, ...notifyOn } }
      : {}),
    updatedAt: toIso(),
  }
  return replaceWorkflow(orgSlug, state, updated)
}

export function updateWorkflowOutputScope(
  orgSlug: string,
  workflowId: string,
  outputAssetScope: WorkflowDefinition["outputAssetScope"],
): WorkflowDefinition | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null
  const updated: WorkflowDefinition = {
    ...workflow,
    outputAssetScope,
    updatedAt: toIso(),
  }
  return replaceWorkflow(orgSlug, state, updated)
}

/* -------------------------------------------------------------------------- */
/* Safe Showcase Dry-Run Engine                                               */
/* -------------------------------------------------------------------------- */

function slugUpper(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
}

function stepDuration(kind: WorkflowStepKind, index: number): number {
  switch (kind) {
    case "agent":
      return 480 + (index % 3) * 60
    case "quality_gate":
      return 360
    case "condition":
      return 120
    case "human_go":
      return 40
    case "connector_action":
      return 240
    default:
      return 100
  }
}

function stepIdsUsingBlockedConnector(
  step: WorkflowStep,
  blocked: ReadonlySet<string>,
): string[] {
  if (step.kind === "connector_action") {
    return blocked.has(step.connectorId) ? [step.connectorId] : []
  }
  if (step.kind === "agent") {
    return (step.requiredConnectorIds ?? []).filter((id) => blocked.has(id))
  }
  return []
}

function createUuid(): string {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID()
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16)
    const value = char === "x" ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

function categoryOriginLabel(category: WorkflowDefinition["category"]): string {
  switch (category) {
    case "strategy_audit":
      return "Workflow · Strategy"
    case "content_video":
      return "Workflow · Content"
    case "channel_ops":
      return "Workflow · Channels"
    case "lead_sales":
      return "Workflow · Sales"
  }
}

function savedAssetCategory(
  kind: NonNullable<WorkflowDefinition["showcaseArtifact"]>["kind"],
): "document" | "media" | "report" {
  if (kind === "video_storyboard" || kind === "social_pack") return "media"
  if (kind === "strategy" || kind === "audit" || kind === "triage_dossier") return "report"
  return "document"
}

function artifactKindTag(kind: NonNullable<WorkflowDefinition["showcaseArtifact"]>["kind"]): string {
  switch (kind) {
    case "strategy":
      return "Strategy blueprint"
    case "audit":
      return "Growth audit"
    case "video_storyboard":
      return "Video storyboard"
    case "social_pack":
      return "Social pack"
    case "triage_dossier":
      return "Triage dossier"
    case "sales_proposal":
      return "Sales proposal"
  }
}

function notifyFollowersForStatus(
  workflow: WorkflowDefinition,
  overallStatus: WorkflowDryRunResult["overallStatus"],
): string[] {
  const notifyOn = {
    completed: workflow.notifyOn?.completed ?? true,
    waitingGo: workflow.notifyOn?.waitingGo ?? true,
    failed: workflow.notifyOn?.failed ?? true,
  }
  const enabled =
    overallStatus === "completed"
      ? notifyOn.completed
      : overallStatus === "waiting_go"
        ? notifyOn.waitingGo
        : notifyOn.failed
  if (!enabled) return []
  return (workflow.followers ?? []).map((follower) => follower.name)
}

/**
 * Deterministic safe dry-run simulator. Never performs external side effects;
 * simulates quality gate rework, stops at Human GO (with approval id), and
 * reports blocked connectors when expired/disconnected.
 */
export function runWorkflowDryRun(
  orgSlug: string,
  workflowId: string,
  options: WorkflowDryRunOptions = {},
): WorkflowDryRunResult | null {
  const state = getWorkflowsState(orgSlug)
  const workflow = state.workflows.find((item) => item.id === workflowId)
  if (!workflow) return null

  const steps = clone(options.useDraft && workflow.draftSteps ? workflow.draftSteps : workflow.publishedSteps)
  const expired = new Set(options.expiredConnectorIds ?? [])
  const blockedConnectorIds = referencedConnectorIds(workflow).filter((id) => expired.has(id))
  const blockedSet = new Set(blockedConnectorIds)

  const startedAt = toIso()
  dryRunCounter += 1
  const runId = `run_WF_DRY_${slugUpper(workflow.slug)}_${Date.now().toString(36)}_${dryRunCounter}`
  const approvalId = `appr_DRY_${slugUpper(workflow.slug)}_${Date.now().toString(36)}_${dryRunCounter}`

  const stepResults: WorkflowDryRunStepResult[] = []
  let overallStatus: WorkflowDryRunResult["overallStatus"] = "completed"
  let usedApprovalId: string | undefined
  let stopped = false
  let stopReason: "waiting_go" | "blocked_connector" | null = null
  let usedBlockedConnectors: string[] = []

  for (let index = 0; index < steps.length; index++) {
    const step = steps[index]
    const stepRunId = `${runId}:s${index + 1}:${step.id}`

    if (stopped) {
      stepResults.push({
        stepRunId,
        stepId: step.id,
        stepName: step.name,
        kind: step.kind,
        status: "simulated_skipped",
        durationMs: 0,
        summary:
          stopReason === "waiting_go"
            ? `Simulated skip: waiting for Human GO before "${step.name}".`
            : `Simulated skip: blocked by connector ${usedBlockedConnectors.join(", ")}.`,
        ...(step.kind === "connector_action"
          ? { externalBlockedNote: `External side effect blocked: ${step.actionName} was not executed.` }
          : {}),
      })
      continue
    }

    const blocking = stepIdsUsingBlockedConnector(step, blockedSet)
    if (blocking.length > 0) {
      stepResults.push({
        stepRunId,
        stepId: step.id,
        stepName: step.name,
        kind: step.kind,
        status: "blocked",
        durationMs: 60,
        summary: `Blocked: connector ${blocking.join(", ")} is expired or disconnected.`,
        externalBlockedNote:
          step.kind === "connector_action"
            ? `External side effect blocked: ${step.actionName} on ${step.connectorId} was not executed.`
            : `Blocked before running "${step.name}" because required connector ${blocking.join(", ")} is unavailable.`,
      })
      overallStatus = "blocked_connector"
      stopped = true
      stopReason = "blocked_connector"
      usedBlockedConnectors = blocking
      continue
    }

    if (step.kind === "agent") {
      stepResults.push({
        stepRunId,
        stepId: step.id,
        stepName: step.name,
        kind: step.kind,
        status: "passed",
        durationMs: stepDuration(step.kind, index),
        summary: step.readOnlyPublicBrain
          ? `Agent ${step.agentId} (v${step.agentVersion}) simulated using public Brain only; output "${step.outputArtifactTitle ?? step.name}".`
          : `Agent ${step.agentId} (v${step.agentVersion}) simulated; output "${step.outputArtifactTitle ?? step.name}".`,
      })
      continue
    }

    if (step.kind === "quality_gate") {
      if (options.simulateQualityRework && step.reworkTargetStepId && step.maxReworkAttempts > 0) {
        stepResults.push({
          stepRunId,
          stepId: step.id,
          stepName: step.name,
          kind: step.kind,
          status: "rework_passed",
          durationMs: stepDuration(step.kind, index),
          summary: `First pass failed "${step.name}"; bounced back to ${step.reworkTargetStepId} and passed rework on attempt 1 of ${step.maxReworkAttempts}.`,
        })
      } else {
        stepResults.push({
          stepRunId,
          stepId: step.id,
          stepName: step.name,
          kind: step.kind,
          status: "passed",
          durationMs: stepDuration(step.kind, index),
          summary: `Reviewer ${step.reviewerAgentId} (v${step.reviewerVersion}) passed ${step.checks.length} checks.`,
        })
      }
      continue
    }

    if (step.kind === "condition") {
      const branchSummary = step.branches
        .map((branch) => `${branch.label} -> ${branch.targetSummary}`)
        .join("; ")
      stepResults.push({
        stepRunId,
        stepId: step.id,
        stepName: step.name,
        kind: step.kind,
        status: "passed",
        durationMs: stepDuration(step.kind, index),
        summary: `Evaluated "${step.expressionLabel}": ${branchSummary}.`,
      })
      continue
    }

    if (step.kind === "human_go") {
      stepResults.push({
        stepRunId,
        stepId: step.id,
        stepName: step.name,
        kind: step.kind,
        status: "waiting_go",
        durationMs: stepDuration(step.kind, index),
        summary: `Waiting for ${step.approverRole} GO on "${step.artifactTitle}" (checkpoint ${step.checkpointKey}, expires in ${step.expiryHours}h).`,
      })
      usedApprovalId = approvalId
      if (blockedConnectorIds.length === 0) {
        overallStatus = "waiting_go"
        stopped = true
        stopReason = "waiting_go"
      }
      continue
    }

    if (step.kind === "connector_action") {
      stepResults.push({
        stepRunId,
        stepId: step.id,
        stepName: step.name,
        kind: step.kind,
        status: "passed",
        durationMs: stepDuration(step.kind, index),
        summary: `Simulated ${step.actionName} on ${step.connectorId}${step.requiresGo ? " after GO" : ""}; no external side effect executed.`,
        externalBlockedNote: `External side effect blocked: ${step.actionName} on ${step.connectorId} was not executed in dry-run.`,
      })
    }
  }

  if (blockedConnectorIds.length > 0) {
    overallStatus = "blocked_connector"
    usedBlockedConnectors = blockedConnectorIds
  }

  const finishedAt = toIso()
  const producedArtifact = workflow.showcaseArtifact
    ? clone(workflow.showcaseArtifact)
    : undefined
  const notifiedFollowers = notifyFollowersForStatus(workflow, overallStatus)

  let savedAsset: WorkflowDryRunResult["savedAsset"]
  if (producedArtifact) {
    const scope = workflow.outputAssetScope === "project" ? "project" : "company"
    const projectId = options.projectId ?? null
    // Strict scope match: never fall a project-scoped output back into company scope.
    if (scope === "company" || projectId) {
      const assetId = createUuid()
      const deliverableStep =
        [...steps]
          .reverse()
          .find(
            (step) =>
              step.kind === "agent" &&
              stepResults.some(
                (result) =>
                  result.stepId === step.id &&
                  (result.status === "passed" || result.status === "rework_passed"),
              ),
          ) ??
        steps.find((step) => step.kind === "agent") ??
        steps[0]
      const deliverableResult = deliverableStep
        ? stepResults.find((result) => result.stepId === deliverableStep.id)
        : undefined
      savedAsset = {
        id: assetId,
        title: producedArtifact.title,
        scope,
        projectId: scope === "project" ? projectId : null,
        shared: scope === "company",
        bucket: "rr-assets",
        objectPathHint:
          scope === "project"
            ? `${orgSlug}/${projectId}/${assetId}`
            : `${orgSlug}/company/${assetId}`,
        category: savedAssetCategory(producedArtifact.kind),
        originLabel: categoryOriginLabel(workflow.category),
        tags: [artifactKindTag(producedArtifact.kind)],
        deliverableLink: {
          workflowId: workflow.id,
          runId,
          stepRunId: deliverableResult?.stepRunId ?? `${runId}:s1`,
          outputKey:
            deliverableStep && deliverableStep.kind === "agent"
              ? (deliverableStep.outputArtifactType ?? deliverableStep.id)
              : "deliverable",
        },
      }
    }
  }

  const result: WorkflowDryRunResult = {
    runId,
    workflowId: workflow.id,
    workflowVersion: workflow.currentVersion,
    mode: "dry_run",
    externalSideEffectsBlocked: true,
    startedAt,
    finishedAt,
    overallStatus,
    blockedConnectorIds: usedBlockedConnectors,
    ...(usedApprovalId ? { approvalId: usedApprovalId } : {}),
    steps: stepResults,
    ...(producedArtifact ? { producedArtifact } : {}),
    notifiedFollowers,
    ...(savedAsset ? { savedAsset } : {}),
  }

  const updatedWorkflow: WorkflowDefinition = {
    ...workflow,
    lastRunId: runId,
    lastRunAt: startedAt,
    runHistory: [result, ...(workflow.runHistory ?? [])],
    updatedAt: finishedAt,
  }
  commitState(orgSlug, {
    ...state,
    workflows: state.workflows.map((item) =>
      item.id === workflow.id ? updatedWorkflow : item,
    ),
  })

  return result
}
