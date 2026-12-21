"use client"

import * as React from "react"
import { IS_MOCK } from "../../lib/data/client"
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CodeIcon,
  CopyIcon,
  ImageIcon,
  LayersIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import {
  CREATOR_SKILLS_REGISTRY,
  type AgentWorkflowStep,
  type ConditionWorkflowBranch,
  type ConditionWorkflowStep,
  type ConnectorActionWorkflowStep,
  type CreatorSkillAgentId,
  type CreatorSkillDefinition,
  type HumanGoWorkflowStep,
  type QualityGateWorkflowStep,
  type WorkflowDefinition,
  type WorkflowDryRunResult,
  type WorkflowStep,
  type WorkflowTriggerBinding,
  type WorkflowTriggerKind,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { TrendSourcesManager } from "./trend-sources-manager"
import type { CanvasSelection } from "./workflow-flow-canvas"
import {
  CONNECTOR_OPTIONS,
  connectorDisplayName,
  dryRunStepStatusMeta,
  formatDurationMs,
  getEffectiveWorkflowSteps,
  normalizeConnectorIconKey,
  resolveWorkflowAgentMeta,
} from "./workflows-helpers"

const CONTEXT_VARIABLE_CHIPS = [
  { token: "{{trigger.payload}}", label: "Trigger info" },
  { token: "{{prev.output}}", label: "Previous step" },
  { token: "{{brand.kit}}", label: "Brand Kit" },
  { token: "{{company.brain}}", label: "Company Brain" },
] as const

const SCHEDULE_PRESETS = [
  { label: "Every day", cronForTime: (hh: string, mm: string) => `${Number(mm)} ${Number(hh)} * * *`, match: /^\d+\s+\d+\s+\*\s+\*\s+\*$/ },
  { label: "Weekdays", cronForTime: (hh: string, mm: string) => `${Number(mm)} ${Number(hh)} * * 1-5`, match: /^\d+\s+\d+\s+\*\s+\*\s+1-5$/ },
  { label: "Every Monday", cronForTime: (hh: string, mm: string) => `${Number(mm)} ${Number(hh)} * * 1`, match: /^\d+\s+\d+\s+\*\s+\*\s+1$/ },
  { label: "Every 6 hours", cronForTime: () => "0 */6 * * *", match: /^0\s+\*\/6\s+\*\s+\*\s+\*$/ },
] as const

const SCHEDULE_TIMES = ["07:00", "08:00", "09:00", "12:00", "17:00", "20:00"] as const

function extractTimeFromCron(cronExpr?: string): string {
  const parts = (cronExpr ?? "").trim().split(/\s+/)
  if (parts.length === 5 && /^\d+$/.test(parts[0]!) && /^\d+$/.test(parts[1]!)) {
    return `${parts[1]!.padStart(2, "0")}:${parts[0]!.padStart(2, "0")}`
  }
  return "07:00"
}

export const WorkflowNodeInspector = React.memo(function WorkflowNodeInspector({
  orgSlug = "workoptional",
  workflow,
  canEdit,
  selection,
  expiredConnectorIds,
  latestDryRun,
  onUpdateStep,
  onUpdateTrigger,
  onOpenConnectors,
  onClose,
  onDuplicateStep,
  onDeleteStep,
}: {
  orgSlug?: string
  workflow: WorkflowDefinition
  canEdit: boolean
  selection: CanvasSelection
  expiredConnectorIds: readonly string[]
  latestDryRun: WorkflowDryRunResult | null
  onUpdateStep: (stepId: string, patch: Partial<WorkflowStep>) => void
  onUpdateTrigger: (triggerId: string, patch: Partial<WorkflowTriggerBinding>) => void
  onOpenConnectors?: () => void
  onClose?: () => void
  onDuplicateStep?: (stepId: string) => void
  onDeleteStep?: (stepId: string) => void
}) {
  const [inspectorTab, setInspectorTab] = React.useState<"config" | "io">("config")
  const [showAdvancedCron, setShowAdvancedCron] = React.useState(false)
  const [newCheckText, setNewCheckText] = React.useState("")
  const [newSampleKey, setNewSampleKey] = React.useState("")
  const [newSampleValue, setNewSampleValue] = React.useState("")

  const steps = getEffectiveWorkflowSteps(workflow)
  const expiredSet = React.useMemo(() => new Set(expiredConnectorIds), [expiredConnectorIds])

  const selectedTrigger =
    selection.kind === "trigger"
      ? workflow.triggers.find((t) => t.id === selection.triggerId) ?? workflow.triggers[0] ?? null
      : null

  const selectedStepIndex =
    selection.kind === "step" ? steps.findIndex((s) => s.id === selection.stepId) : -1
  const selectedStep = selectedStepIndex >= 0 ? steps[selectedStepIndex]! : null

  const currentRunStep =
    selectedStep && latestDryRun
      ? latestDryRun.steps.find((s) => s.stepId === selectedStep.id) ?? null
      : null
  const prevRunStep =
    selectedStepIndex > 0 && latestDryRun
      ? latestDryRun.steps.find((s) => s.stepId === steps[selectedStepIndex - 1]?.id) ?? null
      : null

  const appendVariableToPrompt = (step: AgentWorkflowStep, variable: string) => {
    if (!canEdit) return
    const next = step.promptTemplate
      ? `${step.promptTemplate}${step.promptTemplate.endsWith(" ") ? "" : " "}${variable}`
      : variable
    onUpdateStep(step.id, { promptTemplate: next })
  }

  return (
    <div
      data-testid="workflow-node-inspector"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-card"
    >
      {/* Inspector Sub-Header & Tabs */}
      <div className="shrink-0 border-b border-border/80 px-4 pt-3">
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              {selectedTrigger ? "Trigger Inspector" : selectedStep ? `Step ${selectedStepIndex + 1} Inspector` : "Inspector"}
            </div>
            <h2 className="truncate text-[14px] font-semibold text-foreground">
              {selectedTrigger?.label ?? selectedStep?.name ?? "Select a node"}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!canEdit && (
              <span className="shrink-0 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                Read-only
              </span>
            )}
            {onClose && (
              <button
                type="button"
                data-testid="inspector-close-btn"
                aria-label="Close inspector"
                onClick={onClose}
                className="grid size-7 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div role="tablist" aria-label="Inspector sections" className="flex items-center gap-5">
          {(
            [
              { id: "config", label: "Configuration", icon: SlidersHorizontalIcon },
              { id: "io", label: "Input / Output", icon: CodeIcon },
            ] as const
          ).map((t) => {
            const active = inspectorTab === t.id
            const Icon = t.icon
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                data-testid={`inspector-tab-${t.id}`}
                aria-selected={active}
                onClick={() => setInspectorTab(t.id)}
                className={cn(
                  "relative inline-flex cursor-pointer items-center gap-1.5 px-0.5 pb-2.5 text-[12.5px] font-medium outline-none focus:outline-none",
                  "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full",
                  active
                    ? "text-foreground after:bg-primary"
                    : "text-muted-foreground hover:text-foreground after:bg-transparent",
                )}
              >
                <Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                {t.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Inspector Scroll Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4">
        {inspectorTab === "config" ? (
          <>
            {selectedTrigger && (
              <div data-testid="inspector-trigger-config" className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border-strong/75 bg-muted/25 px-3.5 py-2.5">
                  <div>
                    <div className="text-[12.5px] font-semibold text-foreground">Trigger enabled</div>
                    <div className="text-[11px] text-muted-foreground">
                      Pinned to published v{selectedTrigger.pinnedVersion}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={selectedTrigger.enabled}
                    aria-label="Enable trigger"
                    disabled={!canEdit}
                    onClick={() =>
                      onUpdateTrigger(selectedTrigger.id, { enabled: !selectedTrigger.enabled })
                    }
                    className={cn(
                      "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                      selectedTrigger.enabled
                        ? "border-foreground bg-foreground"
                        : "border-border-strong bg-border-strong/75",
                      !canEdit && "cursor-not-allowed opacity-55",
                    )}
                  >
                    <span
                      className={cn(
                        "block size-4 rounded-full bg-background shadow-2xs transition-transform",
                        selectedTrigger.enabled ? "translate-x-4.5" : "translate-x-0.5",
                      )}
                    />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wf-trigger-label" className="block text-[12px] font-semibold text-foreground">
                    Trigger label
                  </label>
                  <input
                    id="wf-trigger-label"
                    type="text"
                    value={selectedTrigger.label}
                    disabled={!canEdit}
                    onChange={(e) => onUpdateTrigger(selectedTrigger.id, { label: e.target.value })}
                    className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wf-trigger-kind" className="block text-[12px] font-semibold text-foreground">
                    Trigger kind
                  </label>
                  <select
                    id="wf-trigger-kind"
                    value={selectedTrigger.kind}
                    disabled={!canEdit}
                    onChange={(e) =>
                      onUpdateTrigger(selectedTrigger.id, {
                        kind: e.target.value as WorkflowTriggerKind,
                      })
                    }
                    className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                  >
                    <option value="schedule">Schedule (Cron)</option>
                    <option value="connector_event">Connector Event</option>
                    <option value="manual">Manual Launch</option>
                  </select>
                </div>

                {selectedTrigger.kind === "schedule" && (() => {
                  const currentTime = extractTimeFromCron(selectedTrigger.cronExpr)
                  const [curH, curM] = currentTime.split(":")
                  const activePreset =
                    SCHEDULE_PRESETS.find((p) => p.match.test((selectedTrigger.cronExpr ?? "").trim())) ??
                    SCHEDULE_PRESETS[0]
                  return (
                    <div className="space-y-3 rounded-xl border border-border-strong/75 bg-muted/20 p-3.5">
                      <div className="space-y-1.5">
                        <span className="block text-[12px] font-semibold text-foreground">How often should this run?</span>
                        <div className="flex flex-wrap gap-1.5">
                          {SCHEDULE_PRESETS.map((preset) => {
                            const active = activePreset.label === preset.label
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  onUpdateTrigger(selectedTrigger.id, {
                                    cronExpr: preset.cronForTime(curH ?? "07", curM ?? "00"),
                                  })
                                }
                                className={cn(
                                  "cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                                  active
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-border-strong/75 bg-card text-foreground/85 hover:bg-muted",
                                  !canEdit && "cursor-not-allowed opacity-60",
                                )}
                              >
                                {preset.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {activePreset.label !== "Every 6 hours" && (
                        <div className="space-y-1.5">
                          <label htmlFor="wf-trigger-time" className="block text-[12px] font-semibold text-foreground">
                            Run time
                          </label>
                          <select
                            id="wf-trigger-time"
                            value={SCHEDULE_TIMES.includes(currentTime as (typeof SCHEDULE_TIMES)[number]) ? currentTime : "07:00"}
                            disabled={!canEdit}
                            onChange={(e) => {
                              const [hh, mm] = e.target.value.split(":")
                              onUpdateTrigger(selectedTrigger.id, {
                                cronExpr: activePreset.cronForTime(hh ?? "07", mm ?? "00"),
                              })
                            }}
                            className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                          >
                            {SCHEDULE_TIMES.map((t) => (
                              <option key={t} value={t}>
                                {t} ({selectedTrigger.timezone ?? "Asia/Ho_Chi_Minh"})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowAdvancedCron((v) => !v)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        {showAdvancedCron ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
                        <span>Advanced schedule (Cron)</span>
                      </button>

                      {showAdvancedCron && (
                        <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                          <div className="space-y-1">
                            <label htmlFor="wf-trigger-cron" className="block text-[11px] font-semibold text-foreground">
                              Cron expression
                            </label>
                            <input
                              id="wf-trigger-cron"
                              type="text"
                              value={selectedTrigger.cronExpr ?? ""}
                              disabled={!canEdit}
                              onChange={(e) => onUpdateTrigger(selectedTrigger.id, { cronExpr: e.target.value })}
                              placeholder="0 8 * * 1-5"
                              className="h-8 w-full rounded-lg border border-border-strong/80 bg-card px-2.5 font-mono text-[11.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                            />
                          </div>
                          <div className="space-y-1">
                            <label htmlFor="wf-trigger-tz" className="block text-[11px] font-semibold text-foreground">
                              Timezone
                            </label>
                            <input
                              id="wf-trigger-tz"
                              type="text"
                              value={selectedTrigger.timezone ?? "Asia/Ho_Chi_Minh"}
                              disabled={!canEdit}
                              onChange={(e) => onUpdateTrigger(selectedTrigger.id, { timezone: e.target.value })}
                              className="h-8 w-full rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {selectedTrigger.kind === "connector_event" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="wf-trigger-conn" className="block text-[12px] font-semibold text-foreground">
                        Connector
                      </label>
                      <select
                        id="wf-trigger-conn"
                        value={selectedTrigger.connectorId ?? "facebook-page"}
                        disabled={!canEdit}
                        onChange={(e) => onUpdateTrigger(selectedTrigger.id, { connectorId: e.target.value })}
                        className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                      >
                        {CONNECTOR_OPTIONS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="wf-trigger-evt" className="block text-[12px] font-semibold text-foreground">
                        Event type
                      </label>
                      <input
                        id="wf-trigger-evt"
                        type="text"
                        value={selectedTrigger.eventType ?? ""}
                        disabled={!canEdit}
                        onChange={(e) => onUpdateTrigger(selectedTrigger.id, { eventType: e.target.value })}
                        placeholder="comment.created"
                        className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 font-mono text-[12px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                      />
                    </div>
                  </div>
                )}

                {/* n8n-style Pin Sample Data Editor */}
                <div className="space-y-2 rounded-xl border border-border-strong/75 bg-muted/20 p-3.5">
                  <div>
                    <h3 className="text-[12.5px] font-semibold text-foreground">Pin Sample Data</h3>
                    <p className="text-[11px] text-muted-foreground">
                      Pinned test values injected as <span className="font-mono">{`{{trigger.payload}}`}</span> during Dry-run showcases.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {Object.entries(selectedTrigger.samplePayload).map(([k, v]) => (
                      <div key={k} className="flex items-center gap-2">
                        <span className="w-28 shrink-0 truncate rounded bg-muted px-2 py-1 font-mono text-[11px] font-medium text-foreground">
                          {k}
                        </span>
                        <input
                          type="text"
                          data-testid={`pin-sample-input-${k}`}
                          aria-label={`Sample value for ${k}`}
                          value={v}
                          disabled={!canEdit}
                          onChange={(e) =>
                            onUpdateTrigger(selectedTrigger.id, {
                              samplePayload: {
                                ...selectedTrigger.samplePayload,
                                [k]: e.target.value,
                              },
                            })
                          }
                          className="h-7.5 min-w-0 flex-1 rounded-md border border-border-strong/75 bg-card px-2.5 text-[12px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                        />
                        {canEdit && (
                          <button
                            type="button"
                            aria-label={`Remove ${k}`}
                            onClick={() => {
                              const next = { ...selectedTrigger.samplePayload }
                              delete next[k]
                              onUpdateTrigger(selectedTrigger.id, { samplePayload: next })
                            }}
                            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-danger-soft hover:text-destructive"
                          >
                            <Trash2Icon className="size-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="text"
                        placeholder="key"
                        value={newSampleKey}
                        onChange={(e) => setNewSampleKey(e.target.value)}
                        className="h-7.5 w-28 rounded-md border border-border-strong/75 bg-card px-2 font-mono text-[11px] text-foreground outline-none focus:border-primary/60"
                      />
                      <input
                        type="text"
                        placeholder="sample value"
                        value={newSampleValue}
                        onChange={(e) => setNewSampleValue(e.target.value)}
                        className="h-7.5 min-w-0 flex-1 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] text-foreground outline-none focus:border-primary/60"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const key = newSampleKey.trim()
                          if (!key) return
                          onUpdateTrigger(selectedTrigger.id, {
                            samplePayload: {
                              ...selectedTrigger.samplePayload,
                              [key]: newSampleValue.trim() || "sample",
                            },
                          })
                          setNewSampleKey("")
                          setNewSampleValue("")
                        }}
                        className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2 text-[11px] font-medium text-foreground hover:bg-muted"
                      >
                        <PlusIcon className="size-3" aria-hidden="true" />
                        Add
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Agent Step Config */}
            {selectedStep?.kind === "agent" && (
              <div data-testid="inspector-agent-config" className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="wf-step-name" className="block text-[12px] font-semibold text-foreground">
                    Step name
                  </label>
                  <input
                    id="wf-step-name"
                    data-testid="inspector-step-name-input"
                    type="text"
                    value={selectedStep.name}
                    disabled={!canEdit}
                    onChange={(e) => onUpdateStep(selectedStep.id, { name: e.target.value })}
                    className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[12px] font-semibold text-foreground">Specialist</span>
                  <div className="flex flex-wrap gap-1.5">
                    {FIXED_AGENT_TEAM.map((member) => {
                      const wfAgentId = member.id === "closer" ? "cleo" : member.id
                      const active =
                        resolveWorkflowAgentMeta(selectedStep.agentId).artId === member.id
                      return (
                        <button
                          key={member.id}
                          type="button"
                          disabled={!canEdit}
                          onClick={() => {
                            const updatedName = selectedStep.name.replace(
                              /^(Ikigai|Ollie|Scout|Inky|Bea|Zip|Coco|Cleo|Milo|Vero)\s*([—–-]\s*)/i,
                              `${member.name} $2`,
                            )
                            onUpdateStep(selectedStep.id, {
                              agentId: wfAgentId,
                              ...(updatedName !== selectedStep.name ? { name: updatedName } : {}),
                            })
                          }}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1.5 rounded-full border py-1 pr-2.5 pl-1 text-[11.5px] transition-colors",
                            active
                              ? "border-foreground bg-muted/70 font-semibold text-foreground"
                              : "border-border-strong/70 bg-card text-muted-foreground hover:text-foreground",
                            !canEdit && "cursor-not-allowed opacity-65",
                          )}
                        >
                          <span className="shrink-0 overflow-hidden rounded-full">
                            <AgentArt id={member.id} size={18} />
                          </span>
                          <span>{member.name}</span>
                          {active && <CheckIcon className="size-3 shrink-0" aria-hidden="true" />}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wf-step-prompt" className="block text-[12px] font-semibold text-foreground">
                    Prompt instructions
                  </label>
                  <textarea
                    id="wf-step-prompt"
                    data-testid="inspector-step-prompt-input"
                    rows={5}
                    value={selectedStep.promptTemplate}
                    disabled={!canEdit}
                    onChange={(e) => onUpdateStep(selectedStep.id, { promptTemplate: e.target.value })}
                    className="w-full rounded-lg border border-border-strong/80 bg-background/70 p-2.5 text-[12px] leading-relaxed text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">Insert context:</span>
                    {CONTEXT_VARIABLE_CHIPS.map((chip) => (
                      <button
                        key={chip.token}
                        type="button"
                        title={`Insert ${chip.token}`}
                        disabled={!canEdit}
                        onClick={() => appendVariableToPrompt(selectedStep, chip.token)}
                        className="cursor-pointer rounded-full border border-border-strong/75 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground/85 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        + {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Retry & Error Policy + Public Brain Guard */}
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-border-strong/75 bg-muted/20 p-3.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label htmlFor="wf-step-retry" className="block text-[11.5px] font-semibold text-foreground">
                      If this step fails
                    </label>
                    <select
                      id="wf-step-retry"
                      data-testid="inspector-step-retry-select"
                      value={selectedStep.retryCount ?? 1}
                      disabled={!canEdit}
                      onChange={(e) =>
                        onUpdateStep(selectedStep.id, { retryCount: Number(e.target.value) })
                      }
                      className="h-8 w-full rounded-md border border-border-strong/75 bg-card px-2 text-[12px] text-foreground outline-none"
                    >
                      <option value={0}>Stop immediately</option>
                      <option value={1}>Try 1 more time (recommended)</option>
                      <option value={2}>Try up to 2 times</option>
                      <option value={3}>Try up to 3 times</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11.5px] font-semibold text-foreground">Error policy</div>
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      Pause workflow &amp; notify Owner + Followers
                    </p>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border-strong/75 bg-muted/20 px-3.5 py-2.5">
                  <div>
                    <div className="text-[12.5px] font-semibold text-foreground">Public Brain only</div>
                    <div className="text-[11px] text-muted-foreground">
                      Restrict recall strictly to public customer-safe knowledge (required for Coco).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedStep.readOnlyPublicBrain)}
                    disabled={!canEdit}
                    onChange={(e) =>
                      onUpdateStep(selectedStep.id, { readOnlyPublicBrain: e.target.checked })
                    }
                    className="size-4 accent-foreground"
                  />
                </label>

                <CreatorSkillsInspectorSection
                  key={selectedStep.id}
                  stepId={selectedStep.id}
                  agentId={selectedStep.agentId}
                  attachedSkillIds={selectedStep.attachedSkillIds ?? []}
                  canEdit={canEdit}
                  onChange={(nextIds) => onUpdateStep(selectedStep.id, { attachedSkillIds: nextIds })}
                />

                <MediaToolInspectorSection
                  stepId={selectedStep.id}
                  mediaTool={selectedStep.mediaTool ?? "none"}
                  canEdit={canEdit}
                  onChange={(nextTool) => onUpdateStep(selectedStep.id, { mediaTool: nextTool })}
                />

                {selectedStep.agentId.toLowerCase() === "scout" && (
                  <TrendSourcesManager orgSlug={orgSlug} canEdit={canEdit} compact />
                )}
              </div>
            )}

            {/* Quality Gate Config */}
            {selectedStep?.kind === "quality_gate" && (
              <QualityGateInspectorForm
                step={selectedStep}
                allSteps={steps}
                canEdit={canEdit}
                newCheckText={newCheckText}
                onNewCheckTextChange={setNewCheckText}
                onUpdateStep={onUpdateStep}
              />
            )}

            {/* Condition Config */}
            {selectedStep?.kind === "condition" && (
              <ConditionInspectorForm
                step={selectedStep}
                canEdit={canEdit}
                onUpdateStep={onUpdateStep}
              />
            )}

            {/* Human GO Gate Config */}
            {selectedStep?.kind === "human_go" && (
              <HumanGoInspectorForm
                step={selectedStep}
                canEdit={canEdit}
                onUpdateStep={onUpdateStep}
              />
            )}

            {/* Connector Action Config */}
            {selectedStep?.kind === "connector_action" && (
              <ConnectorActionInspectorForm
                step={selectedStep}
                canEdit={canEdit}
                isExpired={expiredSet.has(selectedStep.connectorId)}
                onUpdateStep={onUpdateStep}
                onOpenConnectors={onOpenConnectors}
              />
            )}
          </>
        ) : (
          /* Input / Output n8n-inspired step debugger */
          <div data-testid="inspector-io-panel" className="space-y-4">
            {selectedTrigger ? (
              <div className="space-y-2">
                <div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Pinned Trigger Payload (Output -&gt; Step 1)
                </div>
                <pre className="overflow-x-auto rounded-xl border border-border-strong/75 bg-muted/35 p-3.5 font-mono text-[11.5px] leading-relaxed text-foreground">
                  {JSON.stringify(selectedTrigger.samplePayload, null, 2)}
                </pre>
              </div>
            ) : !latestDryRun || !currentRunStep ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-muted/20 px-4 py-8 text-center">
                <CodeIcon className="mx-auto size-5 text-foreground/50" strokeWidth={1.75} aria-hidden="true" />
                <p className="mt-2 text-[13px] font-medium text-foreground">No execution trace yet</p>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  Run now to inspect live Input -&gt; Output for this step.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Input payload
                    </span>
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {prevRunStep ? `From ${prevRunStep.stepName}` : "From Trigger"}
                    </span>
                  </div>
                  <pre className="overflow-x-auto rounded-xl border border-border-strong/75 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                    {JSON.stringify(
                      prevRunStep
                        ? {
                            previousStep: prevRunStep.stepName,
                            status: prevRunStep.status,
                            summary: prevRunStep.summary,
                          }
                        : workflow.triggers[0]?.samplePayload ?? { manual: true },
                      null,
                      2,
                    )}
                  </pre>
                </div>

                <div className="flex items-center justify-center text-muted-foreground" aria-hidden="true">
                  <ArrowRightIcon className="size-4 rotate-90" />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Step Output ({formatDurationMs(currentRunStep.durationMs)})
                    </span>
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[10.5px] font-semibold",
                        dryRunStepStatusMeta(currentRunStep.status).badge,
                      )}
                    >
                      {dryRunStepStatusMeta(currentRunStep.status).label}
                    </span>
                  </div>
                  <div className="rounded-xl border border-border-strong/75 bg-card p-3.5 text-[12.5px] leading-relaxed text-foreground">
                    <p>{currentRunStep.summary}</p>
                    {currentRunStep.externalBlockedNote && (
                      <p className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11.5px] font-medium text-amber-800 dark:text-amber-300">
                        {currentRunStep.externalBlockedNote}
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {canEdit && selectedStep && (onDuplicateStep || onDeleteStep) && (
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border/80 bg-muted/20 px-4 py-2.5">
          {onDuplicateStep ? (
            <button
              type="button"
              data-testid="inspector-duplicate-step-btn"
              onClick={() => onDuplicateStep(selectedStep.id)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
            >
              <CopyIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>Duplicate step</span>
            </button>
          ) : <span />}
          {onDeleteStep && (
            <button
              type="button"
              data-testid="inspector-delete-step-btn"
              onClick={() => onDeleteStep(selectedStep.id)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/30 bg-card px-2.5 text-[12px] font-medium text-destructive hover:bg-danger-soft/70"
            >
              <Trash2Icon className="size-3.5" aria-hidden="true" />
              <span>Delete step</span>
            </button>
          )}
        </footer>
      )}
    </div>
  )
})

function QualityGateInspectorForm({
  step,
  allSteps,
  canEdit,
  newCheckText,
  onNewCheckTextChange,
  onUpdateStep,
}: {
  step: QualityGateWorkflowStep
  allSteps: readonly WorkflowStep[]
  canEdit: boolean
  newCheckText: string
  onNewCheckTextChange: (v: string) => void
  onUpdateStep: (stepId: string, patch: Partial<WorkflowStep>) => void
}) {
  const candidateTargets = allSteps.filter((s) => s.kind === "agent" && s.id !== step.id)

  return (
    <div data-testid="inspector-quality-config" className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="wf-qg-name" className="block text-[12px] font-semibold text-foreground">
          Quality gate name
        </label>
        <input
          id="wf-qg-name"
          type="text"
          value={step.name}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { name: e.target.value })}
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="wf-qg-reviewer" className="block text-[12px] font-semibold text-foreground">
            Reviewer agent
          </label>
          <select
            id="wf-qg-reviewer"
            value={step.reviewerAgentId}
            disabled={!canEdit}
            onChange={(e) => onUpdateStep(step.id, { reviewerAgentId: e.target.value })}
            className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12.5px] text-foreground outline-none"
          >
            {FIXED_AGENT_TEAM.map((m) => (
              <option key={m.id} value={m.id === "closer" ? "cleo" : m.id}>
                {m.name} ({m.role})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="wf-qg-attempts" className="block text-[12px] font-semibold text-foreground">
            Max rework attempts
          </label>
          <input
            id="wf-qg-attempts"
            type="number"
            min={0}
            max={5}
            value={step.maxReworkAttempts}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdateStep(step.id, { maxReworkAttempts: Math.max(0, Math.min(5, Number(e.target.value) || 0)) })
            }
            className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wf-qg-target" className="block text-[12px] font-semibold text-foreground">
          Rework bounce-back step
        </label>
        <select
          id="wf-qg-target"
          value={step.reworkTargetStepId ?? ""}
          disabled={!canEdit}
          onChange={(e) =>
            onUpdateStep(step.id, { reworkTargetStepId: e.target.value || undefined })
          }
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12.5px] text-foreground outline-none"
        >
          <option value="">None (pause on fail)</option>
          {candidateTargets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <div className="text-[12px] font-semibold text-foreground">Quality checklist ({step.checks.length})</div>
        <ul className="space-y-1.5">
          {step.checks.map((check, i) => (
            <li
              key={`${step.id}-chk-${i}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/25 px-3 py-2 text-[12px] text-foreground"
            >
              <span>{check}</span>
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove check ${i + 1}`}
                  onClick={() =>
                    onUpdateStep(step.id, { checks: step.checks.filter((_, idx) => idx !== i) })
                  }
                  className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-destructive"
                >
                  <Trash2Icon className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>

        {canEdit && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              placeholder="Add quality check rule…"
              value={newCheckText}
              onChange={(e) => onNewCheckTextChange(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-border-strong/75 bg-background/70 px-2.5 text-[12px] text-foreground outline-none focus:border-primary/60"
            />
            <button
              type="button"
              onClick={() => {
                const v = newCheckText.trim()
                if (!v) return
                onUpdateStep(step.id, { checks: [...step.checks, v] })
                onNewCheckTextChange("")
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
        )}
      </div>

      <CreatorSkillsInspectorSection
        key={step.id}
        stepId={step.id}
        agentId={step.reviewerAgentId}
        attachedSkillIds={step.attachedSkillIds ?? []}
        canEdit={canEdit}
        onChange={(nextIds) => onUpdateStep(step.id, { attachedSkillIds: nextIds })}
      />
    </div>
  )
}

function ConditionInspectorForm({
  step,
  canEdit,
  onUpdateStep,
}: {
  step: ConditionWorkflowStep
  canEdit: boolean
  onUpdateStep: (stepId: string, patch: Partial<WorkflowStep>) => void
}) {
  const updateBranch = (branchId: string, patch: Partial<ConditionWorkflowBranch>) => {
    onUpdateStep(step.id, {
      branches: step.branches.map((b) => (b.id === branchId ? { ...b, ...patch } : b)),
    })
  }

  return (
    <div data-testid="inspector-condition-config" className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="wf-cond-name" className="block text-[12px] font-semibold text-foreground">
          Condition node name
        </label>
        <input
          id="wf-cond-name"
          type="text"
          value={step.name}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { name: e.target.value })}
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wf-cond-expr" className="block text-[12px] font-semibold text-foreground">
          Routing expression summary
        </label>
        <input
          id="wf-cond-expr"
          type="text"
          value={step.expressionLabel}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { expressionLabel: e.target.value })}
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
        />
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold text-foreground">Branches ({step.branches.length})</span>
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                onUpdateStep(step.id, {
                  branches: [
                    ...step.branches,
                    {
                      id: `br-${Date.now().toString(36)}`,
                      label: "New branch",
                      condition: "fallback",
                      targetSummary: "Route to specialist",
                      routeType: "continue",
                    },
                  ],
                })
              }
              className="inline-flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-foreground hover:text-primary"
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              Add branch
            </button>
          )}
        </div>

        {step.branches.map((branch) => (
          <div key={branch.id} className="space-y-2 rounded-xl border border-border-strong/75 bg-muted/20 p-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={branch.label}
                disabled={!canEdit}
                onChange={(e) => updateBranch(branch.id, { label: e.target.value })}
                className="h-7.5 min-w-0 flex-1 rounded-md border border-border-strong/75 bg-card px-2 text-[12px] font-semibold text-foreground outline-none"
              />
              <select
                value={branch.routeType}
                disabled={!canEdit}
                onChange={(e) =>
                  updateBranch(branch.id, {
                    routeType: e.target.value as ConditionWorkflowBranch["routeType"],
                  })
                }
                className="h-7.5 rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] text-foreground outline-none"
              >
                <option value="continue">Continue</option>
                <option value="auto_reply">Auto-reply</option>
                <option value="handoff">Handoff</option>
                <option value="escalate">Escalate</option>
              </select>
            </div>
            <input
              type="text"
              value={branch.condition}
              disabled={!canEdit}
              onChange={(e) => updateBranch(branch.id, { condition: e.target.value })}
              placeholder="Condition expression"
              className="h-7.5 w-full rounded-md border border-border-strong/75 bg-card px-2 font-mono text-[11px] text-foreground outline-none"
            />
            <input
              type="text"
              value={branch.targetSummary}
              disabled={!canEdit}
              onChange={(e) => updateBranch(branch.id, { targetSummary: e.target.value })}
              placeholder="Target action summary"
              className="h-7.5 w-full rounded-md border border-border-strong/75 bg-card px-2 text-[11.5px] text-muted-foreground outline-none"
            />
          </div>
        ))}
      </div>
    </div>
  )
}

function HumanGoInspectorForm({
  step,
  canEdit,
  onUpdateStep,
}: {
  step: HumanGoWorkflowStep
  canEdit: boolean
  onUpdateStep: (stepId: string, patch: Partial<WorkflowStep>) => void
}) {
  return (
    <div data-testid="inspector-go-config" className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="wf-go-name" className="block text-[12px] font-semibold text-foreground">
          Gate name
        </label>
        <input
          id="wf-go-name"
          type="text"
          value={step.name}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { name: e.target.value })}
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none focus:border-primary/60 disabled:opacity-65"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="wf-go-role" className="block text-[12px] font-semibold text-foreground">
            Approver role
          </label>
          <select
            id="wf-go-role"
            value={step.approverRole}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdateStep(step.id, {
                approverRole: e.target.value as HumanGoWorkflowStep["approverRole"],
              })
            }
            className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12.5px] text-foreground outline-none"
          >
            <option value="org_admin">Org Admin</option>
            <option value="project_owner">Project Owner</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="wf-go-expiry" className="block text-[12px] font-semibold text-foreground">
            Expiry (hours)
          </label>
          <input
            id="wf-go-expiry"
            type="number"
            min={1}
            max={168}
            value={step.expiryHours}
            disabled={!canEdit}
            onChange={(e) =>
              onUpdateStep(step.id, { expiryHours: Math.max(1, Number(e.target.value) || 24) })
            }
            className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wf-go-artifact" className="block text-[12px] font-semibold text-foreground">
          Artifact reviewed in GO ticket
        </label>
        <input
          id="wf-go-artifact"
          type="text"
          value={step.artifactTitle}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { artifactTitle: e.target.value })}
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wf-go-reason" className="block text-[12px] font-semibold text-foreground">
          Approval reason
        </label>
        <textarea
          id="wf-go-reason"
          rows={3}
          value={step.reason}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { reason: e.target.value })}
          className="w-full rounded-lg border border-border-strong/80 bg-background/70 p-2.5 text-[12px] text-foreground outline-none"
        />
      </div>
    </div>
  )
}

function ConnectorActionInspectorForm({
  step,
  canEdit,
  isExpired,
  onUpdateStep,
  onOpenConnectors,
}: {
  step: ConnectorActionWorkflowStep
  canEdit: boolean
  isExpired: boolean
  onUpdateStep: (stepId: string, patch: Partial<WorkflowStep>) => void
  onOpenConnectors?: () => void
}) {
  return (
    <div data-testid="inspector-connector-config" className="space-y-4">
      {isExpired && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-destructive/30 bg-danger-soft/65 p-3 text-[12px] text-destructive">
          <div className="flex items-start gap-2">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-semibold">
                {connectorDisplayName(step.connectorId)} token expired
              </div>
              <p className="mt-0.5 text-destructive/90">
                Reconnect this integration in Administration -&gt; Connectors before running live publishes.
              </p>
            </div>
          </div>
          {onOpenConnectors && (
            <button
              type="button"
              onClick={onOpenConnectors}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/35 bg-card px-2 py-1 text-[11px] font-semibold text-destructive hover:bg-danger-soft"
            >
              Reconnect
              <ArrowUpRightIcon className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="wf-ca-name" className="block text-[12px] font-semibold text-foreground">
          Action step name
        </label>
        <input
          id="wf-ca-name"
          type="text"
          value={step.name}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { name: e.target.value })}
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] text-foreground outline-none"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wf-ca-connector" className="block text-[12px] font-semibold text-foreground">
          Connected provider
        </label>
        <div className="flex items-center gap-2.5">
          <ConnectorBrandIcon provider={normalizeConnectorIconKey(step.connectorId)} size={34} />
          <select
            id="wf-ca-connector"
            value={step.connectorId}
            disabled={!canEdit}
            onChange={(e) => onUpdateStep(step.id, { connectorId: e.target.value })}
            className="h-8.5 min-w-0 flex-1 rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12.5px] text-foreground outline-none"
          >
            {CONNECTOR_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wf-ca-action" className="block text-[12px] font-semibold text-foreground">
          Action identifier
        </label>
        <input
          id="wf-ca-action"
          type="text"
          value={step.actionName}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { actionName: e.target.value })}
          className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/70 px-3 font-mono text-[12px] text-foreground outline-none"
        />
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border-strong/75 bg-muted/20 px-3.5 py-2.5">
        <div>
          <div className="text-[12.5px] font-semibold text-foreground">Requires Human GO</div>
          <div className="text-[11px] text-muted-foreground">
            Require an approved Human GO gate upstream before invoking this external action.
          </div>
        </div>
        <input
          type="checkbox"
          checked={step.requiresGo}
          disabled={!canEdit}
          onChange={(e) => onUpdateStep(step.id, { requiresGo: e.target.checked })}
          className="size-4 accent-foreground"
        />
      </label>
    </div>
  )
}

const SKILL_CATEGORY_LABELS: Record<CreatorSkillDefinition["category"], string> = {
  trend_intelligence: "Trend Intelligence",
  copywriting: "Copywriting",
  visual_art_direction: "Visual Art Direction",
  video_retention: "9:16 Video",
  brand_qa: "Brand QA",
}

function CreatorSkillsInspectorSection({
  stepId,
  agentId,
  attachedSkillIds,
  canEdit,
  onChange,
}: {
  stepId: string
  agentId: string
  attachedSkillIds: readonly string[]
  canEdit: boolean
  onChange: (nextIds: string[]) => void
}) {
  const [expandedId, setExpandedId] = React.useState<string | null>(attachedSkillIds[0] ?? null)
  const [showAll, setShowAll] = React.useState(false)

  const attachedSet = React.useMemo(() => new Set(attachedSkillIds), [attachedSkillIds])
  const normalizedAgent = agentId.toLowerCase() as CreatorSkillAgentId

  const sortedSkills = React.useMemo(() => {
    const scoreSkill = (skill: CreatorSkillDefinition) => {
      const attached = attachedSet.has(skill.id) ? 2 : 0
      const recommended = skill.recommendedAgents.includes(normalizedAgent) ? 1 : 0
      return attached + recommended
    }
    return [...CREATOR_SKILLS_REGISTRY].sort((a, b) => scoreSkill(b) - scoreSkill(a))
  }, [attachedSet, normalizedAgent])

  const visibleSkills = showAll
    ? sortedSkills
    : sortedSkills.filter(
        (s) => attachedSet.has(s.id) || s.recommendedAgents.includes(normalizedAgent),
      )
  const displaySkills = visibleSkills.length > 0 ? visibleSkills : sortedSkills.slice(0, 3)

  const toggleSkill = (skillId: string) => {
    if (!canEdit) return
    if (attachedSet.has(skillId)) {
      onChange(attachedSkillIds.filter((id) => id !== skillId))
    } else {
      onChange([...attachedSkillIds, skillId])
    }
  }

  return (
    <div
      data-testid={`inspector-creator-skills-${stepId}`}
      className="space-y-2.5 rounded-xl border border-border-strong/75 bg-muted/20 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <LayersIcon className="size-3.5 text-foreground/80" strokeWidth={1.85} aria-hidden="true" />
          <h3 className="text-[12.5px] font-semibold text-foreground">
            Creator Skills (SKILL.md)
          </h3>
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
            {attachedSkillIds.length} active
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowAll((prev) => !prev)}
          className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          {showAll ? "Recommended only" : `All ${CREATOR_SKILLS_REGISTRY.length} skills`}
        </button>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Domain-specific craft playbooks injected directly into this node&apos;s system instructions to prevent generic AI slop.
      </p>

      <div className="space-y-1.5">
        {displaySkills.map((skill) => {
          const isAttached = attachedSet.has(skill.id)
          const isExpanded = expandedId === skill.id
          return (
            <div
              key={skill.id}
              data-testid={`creator-skill-card-${skill.id}`}
              className={cn(
                "rounded-lg border bg-card transition-colors",
                isAttached ? "border-foreground/35" : "border-border-strong/65",
              )}
            >
              <div className="flex items-start gap-2.5 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label={`Attach ${skill.name}`}
                  data-testid={`creator-skill-toggle-${skill.id}`}
                  checked={isAttached}
                  disabled={!canEdit}
                  onChange={() => toggleSkill(skill.id)}
                  className="mt-0.5 size-3.5 shrink-0 cursor-pointer accent-foreground disabled:cursor-not-allowed"
                />

                <button
                  type="button"
                  data-testid={`creator-skill-expand-${skill.id}`}
                  onClick={() => setExpandedId(isExpanded ? null : skill.id)}
                  className="flex min-w-0 flex-1 cursor-pointer items-start justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12px] font-semibold text-foreground">{skill.name}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">
                        v{skill.version}
                      </span>
                      <span className="rounded border border-border/80 px-1.5 py-0.5 text-[9.5px] font-medium text-muted-foreground">
                        {SKILL_CATEGORY_LABELS[skill.category]}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                      {skill.summary}
                    </p>
                  </div>

                  <span className="mt-0.5 shrink-0 text-muted-foreground">
                    {isExpanded ? (
                      <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRightIcon className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>
              </div>

              {isExpanded && (
                <div
                  data-testid={`creator-skill-details-${skill.id}`}
                  className="space-y-2.5 border-t border-border/75 bg-muted/20 px-3 py-2.5 text-[11px]"
                >
                  <div>
                    <div className="flex items-center gap-1 font-semibold uppercase tracking-wide text-[10px] text-foreground/85">
                      <BookOpenIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                      Prompt Rules ({skill.promptRules.length})
                    </div>
                    <ul className="mt-1 space-y-1 pl-3.5 text-muted-foreground list-disc">
                      {skill.promptRules.map((rule, idx) => (
                        <li key={idx} className="leading-snug">
                          {rule}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <div className="font-semibold uppercase tracking-wide text-[10px] text-foreground/85">
                      Anti-Slop Checks ({skill.antiSlopChecks.length})
                    </div>
                    <ul className="mt-1 space-y-1 pl-3.5 text-muted-foreground list-disc">
                      {skill.antiSlopChecks.map((check, idx) => (
                        <li key={idx} className="leading-snug">
                          {check}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <div className="font-semibold uppercase tracking-wide text-[10px] text-foreground/85">
                      Sample Output Pattern
                    </div>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-md border border-border/80 bg-card p-2 font-mono text-[10.5px] leading-relaxed text-foreground/90">
                      {skill.sampleOutputPattern}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MediaToolInspectorSection({
  stepId,
  mediaTool,
  canEdit,
  onChange,
}: {
  stepId: string
  mediaTool: "openai_image" | "openai_video_storyboard" | "none"
  canEdit: boolean
  onChange: (next: "openai_image" | "openai_video_storyboard" | "none") => void
}) {
  const [readiness, setReadiness] = React.useState<{
    checked: boolean
    configured: boolean
    primaryModel: string
  }>({ checked: IS_MOCK, configured: false, primaryModel: "gpt-image-2.6-flare" })

  React.useEffect(() => {
    if (IS_MOCK) return
    let active = true
    if (typeof fetch !== "function") return
    void fetch("/api/workflows/media/generate", { method: "GET", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean; primaryModel?: string } | null) => {
        if (!active || !data) return
        setReadiness({
          checked: true,
          configured: Boolean(data.configured),
          primaryModel: data.primaryModel || "gpt-image-2.6-flare",
        })
      })
      .catch(() => {
        if (active) setReadiness((prev) => ({ ...prev, checked: true }))
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <div
      data-testid={`inspector-media-tool-${stepId}`}
      className="space-y-2.5 rounded-xl border border-border-strong/75 bg-muted/20 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ImageIcon className="size-3.5 text-foreground/80" strokeWidth={1.85} aria-hidden="true" />
          <label htmlFor={`wf-media-tool-${stepId}`} className="text-[12.5px] font-semibold text-foreground">
            Media Generation Tool
          </label>
        </div>

        <span
          data-testid="media-readiness-badge"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10.5px] font-medium",
            readiness.configured
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-border-strong/75 bg-card text-muted-foreground",
          )}
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              readiness.configured ? "bg-emerald-500" : "bg-muted-foreground/60",
            )}
            aria-hidden="true"
          />
          {IS_MOCK ? "WorkOptional.ai media library ready" : readiness.configured
            ? `OpenAI Media Key Ready (${readiness.primaryModel})`
            : "Preview Mode · Key Not Configured"}
        </span>
      </div>

      <div className="relative">
        <select
          id={`wf-media-tool-${stepId}`}
          data-testid="inspector-media-tool-select"
          value={mediaTool}
          disabled={!canEdit}
          onChange={(e) =>
            onChange(e.target.value as "openai_image" | "openai_video_storyboard" | "none")
          }
          className="h-8.5 w-full appearance-none rounded-lg border border-border-strong/80 bg-card pr-8 pl-2.5 text-[12px] font-medium text-foreground outline-none focus:border-primary/60 disabled:cursor-not-allowed disabled:opacity-65"
        >
          <option value="none">None (Text / Strategy only)</option>
          <option value="openai_image">OpenAI Image Studio (gpt-image-2.6-flare / sunburst)</option>
          <option value="openai_video_storyboard">9:16 Video Storyboard + Sora Pack</option>
        </select>
        <ChevronDownIcon
          className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
      </div>

      <p className="text-[11px] leading-snug text-muted-foreground">
        Calls server-side <span className="font-mono">/api/workflows/media/generate</span> using <span className="font-mono">gpt-image-2.6-flare</span> (fast) or <span className="font-mono">gpt-image-2.6-sunburst</span> (precision) with automatic fallback to <span className="font-mono">gpt-image-2</span>.
      </p>
    </div>
  )
}
