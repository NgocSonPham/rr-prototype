"use client"

import * as React from "react"
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  GitBranchIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { getWorkflowsForAgent, useWorkflowsStore, type WorkflowDefinition } from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { WORKFLOW_CATEGORY_META, workflowStatusMeta } from "../workflows/workflows-helpers"
import { AgentArt } from "../agent-art"
import { AgentBrainEditor, type BrainSubTab } from "./agent-brain-editor"
import { AgentChannelsEditor } from "./agent-channels-editor"
import type { WebsiteStudioSubTab } from "./coco-website-studio"
import { AgentOverviewEditor, type InspectorTab } from "./agent-overview-editor"
import { AgentSkillsEditor } from "./agent-skills-editor"
import {
  AgentStudioError,
  archiveAgent,
  cloneVersionConfig,
  deleteAgentDraft,
  getActiveConfig,
  getDraftVersion,
  getLatestVersionNumber,
  getPublishedVersion,
  getVersionRecord,
  PILOT_AGENT_ID,
  publishAgentVersion,
  restoreAgent,
  saveAgentDraft,
  setAgentCurrentVersion,
  validateVersionConfig,
} from "./agent-studio-seed"
import type {
  AgentChannelKind,
  AgentDetailTab,
  AgentStudioRecord,
  AgentVersionConfig,
  AgentVersionRecord,
} from "./agent-studio-types"
import { AgentToolsEditor } from "./agent-tools-editor"
import { areVersionConfigsEqual } from "./agent-version-diff"

export function formatVersionSummary(agent: AgentStudioRecord): string {
  if (!agent.configured) return "Not configured yet"
  const published = getPublishedVersion(agent)
  const draft = getDraftVersion(agent)
  if (published && draft) return `v${published.version} · Draft v${draft.version}`
  if (published) return `v${published.version} Published`
  if (draft) return `Draft v${draft.version}`
  return "Unpublished"
}

export function formatRunCapacity(activeRuns: number): string {
  if (activeRuns <= 0) return "Idle"
  return activeRuns === 1 ? "1 active run" : `${activeRuns} active runs`
}

export type AgentDetailTabItem = {
  id: AgentDetailTab
  label: string
}

export function buildDetailTabs(
  config: AgentVersionConfig,
  agentId?: AgentStudioRecord["templateKey"],
  workflowCount = 0,
): AgentDetailTabItem[] {
  const enabledSkills = config.skills.filter((s) => s.enabled).length
  const pendingCount = config.brain.pendingLessons.length
  const showChannels = agentId === "coco" && Boolean(config.channels && config.channels.length > 0)
  return [
    { id: "overview", label: "Overview" },
    ...(showChannels ? [{ id: "channels" as const, label: `Channels (${config.channels!.length})` }] : []),
    { id: "brain", label: pendingCount > 0 ? `Brain (${pendingCount})` : "Brain" },
    { id: "tools", label: `Tools (${config.tools.length})` },
    { id: "skills", label: `Skills (${enabledSkills})` },
    { id: "workflows", label: `Workflows (${workflowCount})` },
  ]
}

export function AgentDetailTabs({
  tabs,
  activeTab,
  onTabChange,
  flush = false,
}: {
  tabs: readonly AgentDetailTabItem[]
  activeTab: AgentDetailTab
  onTabChange: (tab: AgentDetailTab) => void
  flush?: boolean
}) {
  return (
    <div
      role="tablist"
      aria-label="Agent configuration sections"
      className={cn(
        "flex items-center gap-5 overflow-x-auto",
        !flush && "border-b border-border-strong/75",
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`agent-tab-${tab.id}`}
            aria-selected={isActive}
            aria-controls={`agent-panel-${tab.id}`}
            onClick={() => onTabChange(tab.id)}
            className={cn(
              "relative cursor-pointer whitespace-nowrap rounded-t-md px-1 pt-1 pb-2.5 text-[13px] font-medium",
              "outline-none focus:outline-none focus-visible:bg-muted/70 focus-visible:text-foreground",
              "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full",
              isActive
                ? "text-foreground after:bg-primary"
                : "text-muted-foreground hover:text-foreground after:bg-transparent",
            )}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

function agentRoleInWorkflow(wf: WorkflowDefinition, keys: readonly string[]): string {
  const steps = wf.hasDraft && wf.draftSteps ? wf.draftSteps : wf.publishedSteps
  const roles = new Set<string>()
  for (const s of steps) {
    if (s.kind === "agent" && keys.includes(s.agentId)) roles.add("Agent Step")
    if (s.kind === "quality_gate" && keys.includes(s.reviewerAgentId)) roles.add("Quality Gate Reviewer")
  }
  return [...roles].join(" · ") || "Pinned Specialist"
}

function WorkflowsPanel({
  agentName,
  agentKeys,
  orgSlug,
  workflows,
  onOpenWorkflow,
}: {
  agentName: string
  agentKeys: readonly string[]
  orgSlug: string
  workflows: readonly WorkflowDefinition[]
  onOpenWorkflow?: (workflowId?: string) => void
}) {
  if (workflows.length === 0) {
    return (
      <div
        id="agent-panel-workflows"
        role="tabpanel"
        aria-labelledby="agent-tab-workflows"
        className="rounded-xl border border-dashed border-border-strong bg-card px-6 py-10 text-center shadow-xs"
      >
        <GitBranchIcon className="mx-auto size-5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
        <h2 className="mt-3 text-[14px] font-semibold text-foreground">
          No workflows pin {agentName} yet
        </h2>
        <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
          Workflows will appear here once Workflow Studio pins {agentName}.
        </p>
        <div className="mt-4">
          <a
            href={`/${orgSlug}?section=workflows`}
            onClick={(e) => {
              if (!onOpenWorkflow) return
              e.preventDefault()
              onOpenWorkflow()
            }}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:text-primary"
          >
            Open Company Workflows
            <ArrowRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </a>
        </div>
      </div>
    )
  }

  return (
    <div
      id="agent-panel-workflows"
      role="tabpanel"
      aria-labelledby="agent-tab-workflows"
      data-testid="agent-workflows-backlinks"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold text-foreground">
            Pinned in {workflows.length} {workflows.length === 1 ? "workflow" : "workflows"}
          </h2>
          <p className="text-[12px] text-muted-foreground">
            Workflows that execute {agentName} as an Agent Step or Quality Gate reviewer.
          </p>
        </div>
        <a
          href={`/${orgSlug}?section=workflows`}
          onClick={(e) => {
            if (!onOpenWorkflow) return
            e.preventDefault()
            onOpenWorkflow()
          }}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-foreground hover:text-primary"
        >
          All Company Workflows
          <ArrowRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {workflows.map((wf) => {
          const sMeta = workflowStatusMeta(wf.status)
          const role = agentRoleInWorkflow(wf, agentKeys)
          return (
            <a
              key={wf.id}
              href={`/${orgSlug}?section=workflows&workflow=${wf.id}`}
              data-testid={`agent-workflow-backlink-${wf.id}`}
              onClick={(e) => {
                if (!onOpenWorkflow) return
                e.preventDefault()
                onOpenWorkflow(wf.id)
              }}
              className="group flex flex-col justify-between gap-2.5 rounded-xl border border-border-strong/75 bg-card p-4 shadow-xs transition-all hover:border-foreground/45 hover:shadow-sm"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/85">
                    {WORKFLOW_CATEGORY_META[wf.category].label}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                      sMeta.badge,
                    )}
                  >
                    <span className={cn("size-1.5 rounded-full", sMeta.dot)} aria-hidden="true" />
                    {sMeta.label}
                  </span>
                </div>
                <h3 className="mt-2.5 text-[14px] font-semibold text-foreground group-hover:text-primary">
                  {wf.name}
                </h3>
                <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                  {wf.description}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border/75 pt-2.5 text-[11.5px] text-muted-foreground">
                <span>
                  Role: <strong className="font-medium text-foreground">{role}</strong> · v{wf.currentVersion}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-foreground group-hover:text-primary">
                  Open Studio
                  <ArrowRightIcon className="size-3" aria-hidden="true" />
                </span>
              </div>
            </a>
          )
        })}
      </div>
    </div>
  )
}

export function UnconfiguredAgentNotice({
  agent,
  orgSlug,
  orgName,
  onSelectAgent,
}: {
  agent: AgentStudioRecord
  orgSlug: string
  orgName: string
  onSelectAgent?: (agentId?: string) => void
}) {
  return (
    <div
      className="rounded-xl border border-border-strong/75 bg-card p-6 shadow-xs"
      data-testid="agent-unconfigured-notice"
    >
      <h2 className="text-[15px] font-semibold text-foreground">
        {agent.name} uses the standard specialist template
      </h2>
      <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-foreground/80">
        {agent.name} ({agent.role}) is part of {orgName}&apos;s fixed 8-agent roster and is already available in
        multi-agent chats. Full Agent Studio configuration for {agent.name} will open once configured.
      </p>
      <div className="mt-4 border-t border-border/70 pt-4">
        <a
          href={`/${orgSlug}?section=agents&agent=${PILOT_AGENT_ID}`}
          onClick={(e) => {
            if (onSelectAgent) {
              e.preventDefault()
              onSelectAgent(PILOT_AGENT_ID)
            }
          }}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground transition-colors hover:text-primary"
        >
          Open Inky pilot
          <ArrowRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>
    </div>
  )
}

export function UnsavedChangesDialog({
  nextDraftVersion,
  onSaveAndContinue,
  onDiscardAndContinue,
  onStay,
}: {
  nextDraftVersion: number
  onSaveAndContinue: () => void
  onDiscardAndContinue: () => void
  onStay: () => void
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-dialog-title"
      data-testid="unsaved-changes-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-xl border border-border-strong bg-card p-5 shadow-lg">
        <h2 id="unsaved-dialog-title" className="text-[15px] font-semibold text-foreground">
          You have unsaved changes
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/80">
          Save your edits as Draft v{nextDraftVersion} before leaving, or discard them to keep the last saved version.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onStay}
            className="h-8 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            Stay
          </button>
          <button
            type="button"
            onClick={onDiscardAndContinue}
            className="h-8 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-destructive transition-colors hover:bg-danger-soft"
          >
            Discard changes
          </button>
          <button
            type="button"
            onClick={onSaveAndContinue}
            className="h-8 cursor-pointer rounded-lg bg-primary px-3.5 text-[12.5px] font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
          >
            Save draft
          </button>
        </div>
      </div>
    </div>
  )
}

type PendingTransition = {
  run: () => void
}

type StatusNotice = {
  tone: "info" | "error"
  message: string
}

function defaultViewingVersion(agent: AgentStudioRecord): AgentVersionRecord | null {
  return getDraftVersion(agent) ?? getPublishedVersion(agent) ?? agent.versions[0] ?? null
}

export function AgentDetailView({
  agent,
  orgSlug,
  orgName,
  canAdmin = true,
  onSelectAgent,
  onOpenRuns,
  onOpenWorkflow,
  initialTab = "overview",
  initialInspectorOpen = true,
  initialInspectorTab = "history",
  initialBrainSubTab = "memory",
  initialChannelKind = "website",
  initialWebsiteProfileId = null,
  initialWebsiteSubTab = "look",
  initialDraftOverride,
  initialWorkflows,
}: {
  agent: AgentStudioRecord
  orgSlug: string
  orgName: string
  canAdmin?: boolean
  onSelectAgent?: (agentId?: string) => void
  onOpenRuns?: (agentId: string) => void
  onOpenWorkflow?: (workflowId?: string) => void
  initialTab?: AgentDetailTab
  initialInspectorOpen?: boolean
  initialInspectorTab?: InspectorTab
  initialBrainSubTab?: BrainSubTab
  initialChannelKind?: AgentChannelKind
  initialWebsiteProfileId?: string | null
  initialWebsiteSubTab?: WebsiteStudioSubTab
  initialDraftOverride?: Partial<AgentVersionConfig>
  initialWorkflows?: WorkflowDefinition[]
}) {
  const initialVersion = defaultViewingVersion(agent)
  const [activeTab, setActiveTab] = React.useState<AgentDetailTab>(initialTab)
  const [viewingVersionNumber, setViewingVersionNumber] = React.useState<number | null>(
    initialVersion?.version ?? null,
  )
  const [draftConfig, setDraftConfig] = React.useState<AgentVersionConfig | null>(() => {
    const base = initialVersion?.config ?? getActiveConfig(agent)
    if (!base) return null
    const cloned = cloneVersionConfig(base)
    return initialDraftOverride ? { ...cloned, ...initialDraftOverride } : cloned
  })
  const [inspectorOpen, setInspectorOpen] = React.useState(initialInspectorOpen)
  const [inspectorTab, setInspectorTab] = React.useState<InspectorTab>(initialInspectorTab)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [statusNotice, setStatusNotice] = React.useState<StatusNotice | null>(null)
  const [pendingTransition, setPendingTransition] = React.useState<PendingTransition | null>(null)

  const menuRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [menuOpen])

  const storedWorkflowsState = useWorkflowsStore(orgSlug)
  const workflowsState = React.useMemo(
    () =>
      initialWorkflows && storedWorkflowsState.workflows.length === 0
        ? { workflows: initialWorkflows }
        : storedWorkflowsState,
    [initialWorkflows, storedWorkflowsState],
  )
  const agentWorkflowKeys = React.useMemo(
    () => (agent.templateKey === "closer" ? ["closer", "cleo"] : [agent.templateKey]),
    [agent.templateKey],
  )
  const linkedWorkflows = React.useMemo(() => {
    const seen = new Set<string>()
    const list: WorkflowDefinition[] = []
    for (const key of agentWorkflowKeys) {
      for (const wf of getWorkflowsForAgent(workflowsState, key)) {
        if (!seen.has(wf.id)) {
          seen.add(wf.id)
          list.push(wf)
        }
      }
    }
    return list
  }, [workflowsState, agentWorkflowKeys])

  const viewingVersion =
    getVersionRecord(agent, viewingVersionNumber) ?? defaultViewingVersion(agent)
  const effectiveConfig = draftConfig ?? viewingVersion?.config ?? null

  React.useEffect(() => {
    const tabLabels: Record<AgentDetailTab, string> = {
      overview: "Overview",
      channels: "Channels",
      brain: "Brain",
      tools: "Tools",
      skills: "Skills",
      workflows: "Workflows",
    }
    publishPinScreenContext({
      section: "Agent Team",
      tab: tabLabels[activeTab],
      entityId: agent.templateKey,
      entityTitle: `${agent.name} · ${agent.role}`,
      summary: effectiveConfig?.description || `${agent.name} specialist configuration (${formatVersionSummary(agent)}).`,
      highlights: [
        formatVersionSummary(agent),
        formatRunCapacity(agent.activeRuns),
        ...(effectiveConfig?.brain.useCompanyBrain ? ["Reads Company Brain"] : []),
      ],
    })
    return () => clearPinScreenContext()
  }, [agent, activeTab, effectiveConfig?.description, effectiveConfig?.brain.useCompanyBrain])
  const isDirty =
    Boolean(agent.configured && viewingVersion && effectiveConfig) &&
    !areVersionConfigsEqual(effectiveConfig!, viewingVersion!.config)
  const latestVersion = getLatestVersionNumber(agent)
  const nextDraftVersion = latestVersion + 1
  const validationError =
    isDirty && effectiveConfig ? validateVersionConfig(effectiveConfig) : null

  const canDeleteViewingDraft = Boolean(
    viewingVersion &&
      viewingVersion.stage === "draft" &&
      viewingVersion.version !== agent.currentVersion &&
      agent.versions.length > 1,
  )

  const updateDraft = (updater: (prev: AgentVersionConfig) => AgentVersionConfig) => {
    if (!viewingVersion) return
    setDraftConfig((prev) => updater(prev ?? cloneVersionConfig(viewingVersion.config)))
  }

  const guardTransition = (run: () => void) => {
    if (isDirty) {
      setPendingTransition({ run })
      return
    }
    run()
  }

  const handleBackToRoster = (e?: React.MouseEvent) => {
    if (!onSelectAgent && !isDirty) return
    e?.preventDefault()
    guardTransition(() => {
      onSelectAgent?.(undefined)
    })
  }

  const handleDiscard = () => {
    if (!viewingVersion) return
    setDraftConfig(cloneVersionConfig(viewingVersion.config))
    setStatusNotice({ tone: "info", message: `Discarded unsaved edits to v${viewingVersion.version}.` })
  }

  const handleSaveDraft = (): boolean => {
    if (!effectiveConfig) return false
    const err = validateVersionConfig(effectiveConfig)
    if (err) {
      setStatusNotice({ tone: "error", message: err })
      return false
    }
    try {
      const { version: saved } = saveAgentDraft(orgSlug, agent.templateKey, effectiveConfig, latestVersion)
      setViewingVersionNumber(saved.version)
      setDraftConfig(cloneVersionConfig(saved.config))
      setStatusNotice({
        tone: "info",
        message: `Saved Draft v${saved.version}.${agent.currentVersion != null ? ` Current remains v${agent.currentVersion}.` : ""}`,
      })
      return true
    } catch (error) {
      const msg = error instanceof AgentStudioError ? error.message : "Could not save draft."
      setStatusNotice({ tone: "error", message: msg })
      return false
    }
  }

  const handlePublish = () => {
    if (!viewingVersion || isDirty) return
    try {
      const { version: published } = publishAgentVersion(
        orgSlug,
        agent.templateKey,
        viewingVersion.version,
        agent.currentVersion,
      )
      setViewingVersionNumber(published.version)
      setDraftConfig(cloneVersionConfig(published.config))
      setStatusNotice({
        tone: "info",
        message: `Published v${published.version} as Current.`,
      })
    } catch (error) {
      const msg = error instanceof AgentStudioError ? error.message : "Could not publish version."
      setStatusNotice({ tone: "error", message: msg })
    }
  }

  const handleSetCurrent = (targetVersion: number) => {
    const previousCurrent = agent.currentVersion
    try {
      const updated = setAgentCurrentVersion(orgSlug, agent.templateKey, targetVersion, previousCurrent)
      const record = getVersionRecord(updated, targetVersion)
      if (record) {
        setViewingVersionNumber(record.version)
        setDraftConfig(cloneVersionConfig(record.config))
      }
      setStatusNotice({
        tone: "info",
        message:
          previousCurrent != null && previousCurrent !== targetVersion
            ? `Rolled back Current to v${targetVersion}. v${previousCurrent} remains in History.`
            : `Set Current to v${targetVersion}.`,
      })
    } catch (error) {
      const msg = error instanceof AgentStudioError ? error.message : "Could not switch current version."
      setStatusNotice({ tone: "error", message: msg })
    }
  }

  const handleDeleteDraft = (targetVersion: number) => {
    try {
      const updated = deleteAgentDraft(orgSlug, agent.templateKey, targetVersion)
      const fallback = defaultViewingVersion(updated)
      setViewingVersionNumber(fallback?.version ?? null)
      setDraftConfig(fallback ? cloneVersionConfig(fallback.config) : null)
      setMenuOpen(false)
      setStatusNotice({ tone: "info", message: `Deleted Draft v${targetVersion}.` })
    } catch (error) {
      const msg = error instanceof AgentStudioError ? error.message : "Could not delete draft."
      setStatusNotice({ tone: "error", message: msg })
    }
  }

  const handleArchiveToggle = () => {
    try {
      if (agent.archived) {
        restoreAgent(orgSlug, agent.templateKey)
        setStatusNotice({ tone: "info", message: `Restored ${agent.name} to Active roster.` })
      } else {
        archiveAgent(orgSlug, agent.templateKey)
        setStatusNotice({ tone: "info", message: `Archived ${agent.name}. Version history preserved.` })
      }
      setMenuOpen(false)
    } catch (error) {
      const msg = error instanceof AgentStudioError ? error.message : "Could not update archive status."
      setStatusNotice({ tone: "error", message: msg })
    }
  }

  const handleSelectVersion = (versionNum: number) => {
    if (versionNum === viewingVersion?.version) return
    const target = getVersionRecord(agent, versionNum)
    if (!target) return
    guardTransition(() => {
      setViewingVersionNumber(target.version)
      setDraftConfig(cloneVersionConfig(target.config))
      setStatusNotice(null)
    })
  }

  const isViewingDraft = Boolean(viewingVersion && viewingVersion.stage === "draft")
  const isViewingOlderPublished = Boolean(
    viewingVersion &&
      viewingVersion.stage === "published" &&
      agent.currentVersion != null &&
      viewingVersion.version !== agent.currentVersion,
  )

  const usesSplitScroll = Boolean(
    agent.configured &&
      viewingVersion &&
      effectiveConfig &&
      ((activeTab === "overview" && inspectorOpen) ||
        activeTab === "brain" ||
        (activeTab === "channels" && agent.templateKey === "coco" && effectiveConfig.channels)),
  )

  return (
    <section
      className="flex min-h-full w-full flex-col bg-muted/35 lg:h-full lg:min-h-0 lg:overflow-hidden"
      data-testid="company-agent-detail"
    >
      {/* Locked Full-Bleed Top Header + Tab Bar (zero floating gap or content peeking) */}
      <div
        data-testid="agent-detail-fixed-header"
        className="shrink-0 border-b border-border/80 bg-card/95 backdrop-blur-xs"
      >
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-4 pt-4 pb-0 sm:px-6 lg:px-8">
          <header
            className={cn(
              "flex flex-wrap items-center justify-between gap-4",
              !(agent.configured && viewingVersion && effectiveConfig) && "pb-4",
            )}
          >
          <div className="flex min-w-0 items-center gap-3">
            <a
              href={`/${orgSlug}?section=agents`}
              aria-label="Back to Agent Team"
              title="Back to Agent Team"
              onClick={handleBackToRoster}
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-border-strong/70 bg-background/70 text-foreground/75 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ArrowLeftIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </a>

            <div className="shrink-0 overflow-hidden rounded-full ring-2 ring-background shadow-xs">
              <AgentArt id={agent.templateKey} size={48} />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[18px] font-semibold tracking-tight text-foreground">
                  {agent.name}
                </h1>
                <span className="rounded-md bg-muted px-2 py-0.5 text-[12px] font-medium text-foreground/80">
                  {agent.shortRole}
                </span>

                {agent.configured && agent.currentVersion != null && (
                  <span
                    data-testid="agent-current-badge"
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400"
                  >
                    <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    Current v{agent.currentVersion}
                  </span>
                )}

                {agent.configured && isViewingDraft && viewingVersion && (
                  <span
                    data-testid="agent-draft-badge"
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-400"
                  >
                    <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                    Viewing Draft v{viewingVersion.version}
                  </span>
                )}

                {agent.configured && isViewingOlderPublished && viewingVersion && (
                  <span className="rounded-md bg-muted px-2 py-0.5 text-[12px] font-medium text-foreground/75">
                    Viewing v{viewingVersion.version}
                  </span>
                )}

                {isDirty && (
                  <span
                    data-testid="agent-unsaved-badge"
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary-soft px-2 py-0.5 text-[12px] font-medium text-primary"
                  >
                    <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                    Unsaved changes
                  </span>
                )}

                {agent.archived && (
                  <span className="rounded-md border border-border-strong bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground">
                    Archived
                  </span>
                )}
              </div>

              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted-foreground">
                {agent.configured && effectiveConfig ? (
                  <>
                    <a
                      href={`/${orgSlug}?section=runs&agent=${agent.templateKey}`}
                      onClick={(e) => {
                        if (!onOpenRuns && !isDirty) return
                        e.preventDefault()
                        guardTransition(() => {
                          onOpenRuns?.(agent.templateKey)
                        })
                      }}
                      className="font-medium text-foreground/80 underline-offset-4 hover:text-primary hover:underline"
                    >
                      {formatRunCapacity(agent.activeRuns)} · View runs
                    </a>
                    <span aria-hidden="true">·</span>
                    <span>Up to {effectiveConfig.guardrails.maxConcurrentRuns} parallel runs</span>
                    {effectiveConfig.brain.useCompanyBrain && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Reads Company Brain</span>
                      </>
                    )}
                  </>
                ) : (
                  <span>Not configured yet · Standard template</span>
                )}
              </p>
            </div>
          </div>

          {agent.configured && viewingVersion && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={activeTab === "overview" && inspectorOpen}
                onClick={() => {
                  if (activeTab !== "overview") {
                    setActiveTab("overview")
                    setInspectorOpen(true)
                  } else {
                    setInspectorOpen((open) => !open)
                  }
                }}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors",
                  activeTab === "overview" && inspectorOpen
                    ? "border-border-strong bg-muted text-foreground"
                    : "border-border-strong/70 bg-card text-foreground/80 hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <HistoryIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                History
              </button>

              {isDirty && (
                <>
                  <button
                    type="button"
                    onClick={handleDiscard}
                    className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12.5px] font-medium text-foreground/85 transition-colors hover:bg-muted"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(validationError)}
                    onClick={handleSaveDraft}
                    className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Save draft (v{nextDraftVersion})
                  </button>
                </>
              )}

              {!isDirty && isViewingDraft && (
                <button
                  type="button"
                  onClick={handlePublish}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
                >
                  Publish v{viewingVersion.version}
                </button>
              )}

              {!isDirty && isViewingOlderPublished && (
                <button
                  type="button"
                  onClick={() => handleSetCurrent(viewingVersion.version)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-semibold text-background shadow-xs transition-colors hover:bg-foreground/90"
                >
                  <RotateCcwIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Set current (v{viewingVersion.version})
                </button>
              )}

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  aria-label="More actions"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border-strong/70 bg-card text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
                >
                  <MoreHorizontalIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-30 mt-1.5 w-48 rounded-lg border border-border-strong bg-popover p-1 shadow-md"
                  >
                    {canDeleteViewingDraft && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleDeleteDraft(viewingVersion.version)}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] font-medium text-destructive transition-colors hover:bg-danger-soft"
                      >
                        <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Delete draft v{viewingVersion.version}
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleArchiveToggle}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      {agent.archived ? (
                        <>
                          <ArchiveRestoreIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                          Restore agent
                        </>
                      ) : (
                        <>
                          <ArchiveIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                          Archive agent
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </header>

          {statusNotice && (
            <div
              role={statusNotice.tone === "error" ? "alert" : "status"}
              data-testid="agent-status-banner"
              className={cn(
                "flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-[12.5px] font-medium",
                statusNotice.tone === "error"
                  ? "border-destructive/30 bg-danger-soft text-destructive"
                  : "border-border-strong/75 bg-background text-foreground/90",
              )}
            >
              <span>{statusNotice.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setStatusNotice(null)}
                className="grid size-6 shrink-0 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          )}

          {agent.configured && viewingVersion && effectiveConfig && (
            <AgentDetailTabs
              tabs={buildDetailTabs(effectiveConfig, agent.templateKey, linkedWorkflows.length)}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              flush
            />
          )}
        </div>
      </div>

      {/* Active Tab Body */}
      <div
        className={cn(
          "flex-1 lg:min-h-0",
          usesSplitScroll ? "lg:overflow-hidden" : "lg:overflow-y-auto lg:overscroll-contain",
        )}
      >
        <div
          className={cn(
            "mx-auto flex w-full max-w-[1280px] flex-col px-4 py-4 sm:px-6 lg:px-8",
            usesSplitScroll && "lg:h-full lg:min-h-0 lg:overflow-hidden",
          )}
        >
          {agent.configured && viewingVersion && effectiveConfig ? (
            <>
              {activeTab === "overview" && (
                <AgentOverviewEditor
                  orgSlug={orgSlug}
                  agent={agent}
                  viewingVersion={viewingVersion}
                  draftConfig={effectiveConfig}
                  isDirty={isDirty}
                  inspectorOpen={inspectorOpen}
                  inspectorTab={inspectorTab}
                  onInspectorTabChange={setInspectorTab}
                  onChangeConfig={updateDraft}
                  onSelectVersion={handleSelectVersion}
                  onRollbackVersion={handleSetCurrent}
                  onDeleteDraft={handleDeleteDraft}
                  validationError={validationError}
                />
              )}
              {activeTab === "channels" && agent.templateKey === "coco" && effectiveConfig.channels && (
                <AgentChannelsEditor
                  orgSlug={orgSlug}
                  canAdmin={canAdmin}
                  channels={effectiveConfig.channels}
                  initialSelectedKind={initialChannelKind}
                  initialWebsiteProfileId={initialWebsiteProfileId}
                  initialWebsiteSubTab={initialWebsiteSubTab}
                  onChangeChannels={(updater) =>
                    updateDraft((prev) => ({ ...prev, channels: updater(prev.channels ?? []) }))
                  }
                />
              )}
              {activeTab === "brain" && (
                <AgentBrainEditor
                  agent={agent}
                  brain={effectiveConfig.brain}
                  initialSubTab={initialBrainSubTab}
                  onChangeBrain={(updater) =>
                    updateDraft((prev) => ({ ...prev, brain: updater(prev.brain) }))
                  }
                />
              )}
              {activeTab === "tools" && (
                <AgentToolsEditor
                  tools={effectiveConfig.tools}
                  onChangeTools={(updater) =>
                    updateDraft((prev) => ({ ...prev, tools: updater(prev.tools) }))
                  }
                />
              )}
              {activeTab === "skills" && (
                <AgentSkillsEditor
                  skills={effectiveConfig.skills}
                  onChangeSkills={(updater) =>
                    updateDraft((prev) => ({ ...prev, skills: updater(prev.skills) }))
                  }
                />
              )}
              {activeTab === "workflows" && (
                <WorkflowsPanel
                  agentName={agent.name}
                  agentKeys={agentWorkflowKeys}
                  orgSlug={orgSlug}
                  workflows={linkedWorkflows}
                  onOpenWorkflow={onOpenWorkflow}
                />
              )}
            </>
          ) : (
            <UnconfiguredAgentNotice
              agent={agent}
              orgSlug={orgSlug}
              orgName={orgName}
              onSelectAgent={onSelectAgent}
            />
          )}
        </div>
      </div>

      {pendingTransition && (
        <UnsavedChangesDialog
          nextDraftVersion={nextDraftVersion}
          onStay={() => setPendingTransition(null)}
          onDiscardAndContinue={() => {
            const next = pendingTransition
            if (viewingVersion) {
              setDraftConfig(cloneVersionConfig(viewingVersion.config))
            }
            setPendingTransition(null)
            next.run()
          }}
          onSaveAndContinue={() => {
            const next = pendingTransition
            if (handleSaveDraft()) {
              setPendingTransition(null)
              next.run()
            } else {
              setPendingTransition(null)
            }
          }}
        />
      )}
    </section>
  )
}
