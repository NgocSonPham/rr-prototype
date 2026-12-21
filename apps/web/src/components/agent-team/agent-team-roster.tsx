"use client"

import { EmptyState } from "../ui/empty-state"

import * as React from "react"
import { ArrowRightIcon, BotIcon, MessageSquareIcon, SlidersHorizontalIcon } from "lucide-react"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { Portrait, colors as PORTRAIT_COLORS } from "../assistant/portrait"
import { useAssistant } from "../assistant/state"
import { ListSearchInput } from "../shell/list-controls"
import { PageHeader } from "../shell/page-header"
import { AgentDetailView, formatRunCapacity, formatVersionSummary } from "./agent-detail-view"
import type { BrainSubTab } from "./agent-brain-editor"
import type { WebsiteStudioSubTab } from "./coco-website-studio"
import type { InspectorTab } from "./agent-overview-editor"
import {
  filterStudioAgents,
  getActiveConfig,
  getClientStudioAgents,
  getDraftVersion,
  getServerStudioAgents,
  subscribeStudioAgents,
} from "./agent-studio-seed"
export { filterStudioAgents } from "./agent-studio-seed"
import type {
  AgentChannelKind,
  AgentDetailTab,
  AgentRosterStatusFilter,
  AgentStudioRecord,
  AgentVersionConfig,
} from "./agent-studio-types"

export function formatCapabilitySummary(agent: AgentStudioRecord): string {
  const config = getActiveConfig(agent)
  if (!agent.configured || !config) return "Not configured yet"
  const toolsCount = config.tools.length
  const skillsCount = config.skills.filter((s) => s.enabled).length
  const parts: string[] = []
  if (config.brain.useCompanyBrain) parts.push("Brain")
  parts.push(toolsCount === 1 ? "1 tool" : `${toolsCount} tools`)
  parts.push(skillsCount === 1 ? "1 skill" : `${skillsCount} skills`)
  return parts.join(" · ")
}

function AgentRosterCard({
  agent,
  orgSlug,
  onSelectAgent,
  onOpenRuns,
}: {
  agent: AgentStudioRecord
  orgSlug: string
  onSelectAgent?: (agentId?: string) => void
  onOpenRuns?: (agentId: string) => void
}) {
  const config = getActiveConfig(agent)
  const hasDraft = Boolean(getDraftVersion(agent))
  const summaryCopy = agent.configured && config ? config.description : agent.tagline
  const roleSubtitle =
    agent.shortRole.trim().toLowerCase() === agent.role.trim().toLowerCase()
      ? agent.role
      : `${agent.shortRole} · ${agent.role}`

  return (
    <a
      href={`/${orgSlug}?section=agents&agent=${agent.templateKey}`}
      data-testid={`agent-card-${agent.templateKey}`}
      onClick={(e) => {
        if (onSelectAgent) {
          e.preventDefault()
          onSelectAgent(agent.templateKey)
        }
      }}
      className={cn(
        "group flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/45",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="shrink-0 overflow-hidden rounded-full ring-2 ring-background shadow-2xs">
          <AgentArt id={agent.templateKey} size={44} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[14.5px] font-semibold text-foreground">{agent.name}</span>
            {agent.configured ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-foreground/65 transition-colors group-hover:text-primary">
                <span>Open studio</span>
                <ArrowRightIcon
                  className="size-3.5 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </span>
            ) : (
              <ArrowRightIcon
                className="size-4 shrink-0 text-foreground/55 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            )}
          </div>
          <p className="truncate text-[12.5px] text-muted-foreground">{roleSubtitle}</p>
        </div>
      </div>

      <p
        className={cn(
          "line-clamp-2 text-[13px] leading-relaxed",
          agent.configured ? "text-foreground/85" : "text-muted-foreground",
        )}
      >
        {summaryCopy}
      </p>

      {agent.configured ? (
        <div className="mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-border/75 pt-2.5 text-[12px] text-muted-foreground">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-medium",
              hasDraft
                ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
            )}
          >
            <span
              className={cn("size-1.5 rounded-full", hasDraft ? "bg-amber-500" : "bg-emerald-500")}
              aria-hidden="true"
            />
            {formatVersionSummary(agent)}
          </span>
          <span className="text-foreground/80">{formatCapabilitySummary(agent)}</span>
          <span aria-hidden="true" className="text-border-strong">
            ·
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              onOpenRuns?.(agent.templateKey)
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 text-foreground/75 underline-offset-4 hover:text-primary hover:underline"
          >
            {agent.activeRuns > 0 && (
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            )}
            <span>{formatRunCapacity(agent.activeRuns)}</span>
          </button>
        </div>
      ) : (
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-[12px] text-muted-foreground">
          <span>Not configured yet</span>
          <span className="text-faint">Setup pending</span>
        </div>
      )}
    </a>
  )
}

export function PersonalAssistantRow({
  name,
  avatarIndex,
  orgSlug,
  onEditProfile,
  onOpenChat,
}: {
  name: string
  avatarIndex: number
  orgSlug: string
  onEditProfile?: () => void
  onOpenChat?: () => void
}) {
  const safeAvatar =
    Number.isInteger(avatarIndex) && avatarIndex >= 0 && avatarIndex < PORTRAIT_COLORS.length ? avatarIndex : 0

  return (
    <section
      aria-label="Personal assistant"
      data-testid="personal-assistant-row"
      className="mt-2 border-t border-border-strong/75 pt-6"
    >
      <h2 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Personal assistant
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong/75 bg-card px-4 py-3.5 shadow-xs">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="size-10 shrink-0 overflow-hidden rounded-full bg-muted/40 ring-2 ring-background shadow-2xs [&_svg]:size-full">
            <Portrait index={safeAvatar} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[14.5px] font-semibold text-foreground">{name}</div>
            <p className="text-[12.5px] text-foreground/75">
              Private across Company and Projects — not counted in the 8-agent roster.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onEditProfile}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <SlidersHorizontalIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            Profile
          </button>
          <a
            href={`/${orgSlug}`}
            onClick={(e) => {
              if (onOpenChat) {
                e.preventDefault()
                onOpenChat()
              }
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <MessageSquareIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            Open chat
          </a>
        </div>
      </div>
    </section>
  )
}

export type AgentTeamRosterProps = {
  orgSlug: string
  orgName: string
  canAdmin?: boolean
  selectedAgentId?: string | null
  onSelectAgent?: (agentId?: string) => void
  onOpenChat?: () => void
  onOpenRuns?: (agentId: string) => void
  onOpenWorkflow?: (workflowId?: string) => void
  /** Optional overrides primarily used by deterministic unit tests. */
  initialAgents?: readonly AgentStudioRecord[]
  initialSearch?: string
  initialStatusFilter?: AgentRosterStatusFilter
  initialDetailTab?: AgentDetailTab
  initialInspectorOpen?: boolean
  initialInspectorTab?: InspectorTab
  initialBrainSubTab?: BrainSubTab
  initialChannelKind?: AgentChannelKind
  initialWebsiteProfileId?: string | null
  initialWebsiteSubTab?: WebsiteStudioSubTab
  initialDraftOverride?: Partial<AgentVersionConfig>
}

export function AgentTeamRoster({
  orgSlug,
  orgName,
  canAdmin = true,
  selectedAgentId,
  onSelectAgent,
  onOpenChat,
  onOpenRuns,
  onOpenWorkflow,
  initialAgents,
  initialSearch = "",
  initialStatusFilter = "active",
  initialDetailTab = "overview",
  initialInspectorOpen = true,
  initialInspectorTab = "history",
  initialBrainSubTab = "memory",
  initialChannelKind = "website",
  initialWebsiteProfileId = null,
  initialWebsiteSubTab = "look",
  initialDraftOverride,
}: AgentTeamRosterProps) {
  const assistant = useAssistant()
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeStudioAgents(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(() => getClientStudioAgents(orgSlug), [orgSlug])
  const storedAgents = React.useSyncExternalStore(subscribe, getSnapshot, getServerStudioAgents)
  const agents = initialAgents ?? storedAgents

  const [search, setSearch] = React.useState(initialSearch)
  const [statusFilter, setStatusFilter] = React.useState<AgentRosterStatusFilter>(initialStatusFilter)

  const selected = selectedAgentId ? agents.find((a) => a.templateKey === selectedAgentId) : undefined

  if (selected) {
    return (
      <AgentDetailView
        key={selected.templateKey}
        agent={selected}
        orgSlug={orgSlug}
        orgName={orgName}
        canAdmin={canAdmin}
        onSelectAgent={onSelectAgent}
        onOpenRuns={onOpenRuns}
        onOpenWorkflow={onOpenWorkflow}
        initialTab={initialDetailTab}
        initialInspectorOpen={initialInspectorOpen}
        initialInspectorTab={initialInspectorTab}
        initialBrainSubTab={initialBrainSubTab}
        initialChannelKind={initialChannelKind}
        initialWebsiteProfileId={initialWebsiteProfileId}
        initialWebsiteSubTab={initialWebsiteSubTab}
        initialDraftOverride={initialDraftOverride}
      />
    )
  }

  const activeCount = agents.filter((a) => !a.archived).length
  const archivedCount = agents.filter((a) => a.archived).length
  const filtered = filterStudioAgents(agents, search, statusFilter)
  const configuredAgents = filtered.filter((a) => a.configured)
  const upcomingAgents = filtered.filter((a) => !a.configured)

  const assistantName = assistant?.data?.profile?.name?.trim() || "Ikigai"
  const assistantAvatar = assistant?.data?.profile?.avatar ?? 0

  return (
    <div className="flex min-h-full w-full flex-col bg-muted/35">
      <PageHeader
        testId="agent-team-header"
        className="md:flex md:h-[61px] md:items-center md:gap-6 md:pt-0 md:[&>div:last-child]:mt-0 md:[&>div:last-child]:flex-1"
        title="Agent Team"
        icon={<BotIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />}
        summary={`8 company specialists shared across ${orgName}.`}
        tabs={[
          { id: "active", label: `Active (${activeCount})`, testId: "agent-tab-active" },
          { id: "archived", label: `Archived (${archivedCount})`, testId: "agent-tab-archived" },
        ]}
        activeTab={statusFilter}
        onTabChange={(id) => setStatusFilter(id as AgentRosterStatusFilter)}
        tablistLabel="Agent status filter"
        controls={
          <ListSearchInput
            ariaLabel="Search agents"
            testId="agent-roster-search"
            value={search}
            onChange={setSearch}
            placeholder="Search agents by name or role…"
            className="w-48 sm:w-64"
          />
        }
      />

      <section
        className="flex w-full flex-col gap-6 px-4 py-5 sm:px-6"
        data-testid="company-agent-team"
      >
        {filtered.length === 0 ? (
          <EmptyState
            testId="agent-roster-empty"
            surface="subtle"
            title={search.trim() ? `No agents match “${search.trim()}”.` : "No archived agents."}
            description={search.trim() ? "Try another name or role keyword." : "Archived company specialists will appear here."}
            action={search.trim() && <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="cursor-pointer font-semibold underline">Clear search</button>}
          />
        ) : (
          <div className="flex flex-col gap-6">
            {configuredAgents.length > 0 && (
              <div className="flex flex-col gap-2.5" data-testid="agent-group-configured">
                {upcomingAgents.length > 0 && (
                  <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Configured ({configuredAgents.length})
                  </h2>
                )}
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {configuredAgents.map((agent) => (
                    <AgentRosterCard
                      key={agent.templateKey}
                      agent={agent}
                      orgSlug={orgSlug}
                      onSelectAgent={onSelectAgent}
                      onOpenRuns={onOpenRuns}
                    />
                  ))}
                </div>
              </div>
            )}

            {upcomingAgents.length > 0 && (
              <div className="flex flex-col gap-2.5" data-testid="agent-group-upcoming">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Remaining crew · Setup pending ({upcomingAgents.length})
                </h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {upcomingAgents.map((agent) => (
                    <AgentRosterCard
                      key={agent.templateKey}
                      agent={agent}
                      orgSlug={orgSlug}
                      onSelectAgent={onSelectAgent}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <PersonalAssistantRow
          name={assistantName}
          avatarIndex={assistantAvatar}
          orgSlug={orgSlug}
          onEditProfile={() => assistant?.edit(true)}
          onOpenChat={onOpenChat}
        />
      </section>
    </div>
  )
}
