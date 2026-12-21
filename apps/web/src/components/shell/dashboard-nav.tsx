"use client"

import * as React from "react"
import {
  ActivityIcon,
  BookOpenIcon,
  BotIcon,
  BrainIcon,
  CalendarDays,
  ChevronRightIcon,
  ClipboardListIcon,
  ContactRound,
  CreditCardIcon,
  FolderIcon,
  FolderKanbanIcon,
  Headset,
  ImagesIcon,
  ListChecks,
  Megaphone,
  PaletteIcon,
  PlugIcon,
  SettingsIcon,
  UsersIcon,
  WorkflowIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { IS_RELEASE } from "../../lib/release"
import type { View } from "../../lib/store"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { AssistantSidebar } from "../assistant/sidebar"
import { FIXED_AGENT_TEAM } from "./agent-team"
import { RailFlyout, type RailFlyoutItem } from "./rail-flyout"

export type CompanySection =
  | "home"
  | "overview"
  | "tasks"
  | "ideas"
  | "campaigns"
  | "content-library"
  | "schedule"
  | "insights"
  | "conversations"
  | "leads"
  | "agents"
  | "workflows"
  | "runs"
  | "brand"
  | "brain"
  | "assets"
  | "people"
  | "projects"
  | "connectors"
  | "billing"

export type DashboardNavGroup = "workspace" | "work" | "engine" | "resources" | "settings"

export type DashboardNavItem = {
  id: string
  label: string
  icon: React.ElementType
  href?: string
  active?: boolean
  onClick?: (e?: React.MouseEvent) => void
  badge?: number
  badgeTone?: "danger" | "muted"
  dot?: boolean
  soon?: boolean
  outlined?: boolean
  testId?: string
  railTestId?: string
  group?: DashboardNavGroup
}

/** The validated project for a route id: never falls back to the active flag. */
export function findProject(org: Company | null | undefined, projectId?: string) {
  return org && projectId ? org.projects.find((project) => project.id === projectId) : undefined
}

/**
 * Builds the canonical unified zero-duplication navigation items shared identically by
 * both Company and Project scopes (in `!IS_RELEASE`).
 * - Top: Approvals & Tasks (below Pin AssistantSidebar)
 * - WORK: Overview, Campaigns, Content Library, Schedule, Conversations, Leads (Insights merged into Overview)
 * - AI ENGINE: Workflows, Agent Team, Runs & Traces
 * - RESOURCES: Media Assets, Brand Kit (shared resources — zero Company vs Project duplication)
 * - SETTINGS: Channels & Connectors, Project Settings (project-only), People, Projects, Usage & Billing (Org Admin)
 */
export function companyNavItems({
  org,
  hasAssets = true,
  inProject,
  projectId,
  projectSlug,
  activeProjectView,
  activeSection,
  activeTasks,
  activeAssets,
  canManageProject,
  unreadConversations,
  onSelectProjectView,
  tasksBadge,
  runsBadge,
  brainBadge,
  connectorsBadge,
  connectorsAlertDot,
}: {
  org: Company
  hasAssets?: boolean
  inProject?: boolean
  projectId?: string
  projectSlug?: string
  activeProjectView?: string
  activeSection?: CompanySection
  activeTasks?: boolean
  activeAssets?: boolean
  canManageProject?: boolean
  unreadConversations?: number
  onSelectProjectView?: (view: View) => void
  tasksBadge?: number
  runsBadge?: number
  brainBadge?: number
  connectorsBadge?: number
  connectorsAlertDot?: boolean
}): DashboardNavItem[] {
  const base = "/" + org.slug
  const currentProject = projectSlug
    ? { slug: projectSlug }
    : findProject(org, projectId)
  const sectionBase = inProject && currentProject ? `${base}/${currentProject.slug}` : base
  const sec = activeSection ?? (activeTasks ? "tasks" : activeAssets ? "assets" : "home")
  const overlayActive = Boolean(inProject && sec !== "home")

  const projectViewClick = (view: View) =>
    inProject && onSelectProjectView
      ? (e?: React.MouseEvent) => {
          if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return
          e?.preventDefault()
          onSelectProjectView(view)
        }
      : undefined

  const items: DashboardNavItem[] = [
    // Top personal action queue (sits directly under Pin AssistantSidebar)
    {
      id: "company-tasks",
      label: "Approvals & Tasks",
      icon: ListChecks,
      href: inProject && currentProject ? `${sectionBase}?section=tasks` : `${base}?tasks=mine`,
      active:
        (!inProject && (!!activeTasks || sec === "tasks")) ||
        (!!inProject && (sec === "tasks" || (!overlayActive && activeProjectView === "inbox"))),
      badge: tasksBadge,
      badgeTone: "danger",
      group: "workspace",
      testId: "nav-company-tasks",
      railTestId: "rail-company-tasks",
    },

    // WORK — identical structure at Company & Project (Insights lives as a tab inside Overview)
    {
      id: "work-overview",
      label: "Overview",
      icon: ClipboardListIcon,
      href: inProject ? "#overview" : `${base}?section=overview`,
      onClick: projectViewClick("overview"),
      active: inProject
        ? (!overlayActive && activeProjectView === "overview") || sec === "overview" || sec === "insights"
        : sec === "overview" || sec === "insights",
      group: "work",
      testId: "nav-work-overview",
      railTestId: "rail-work-overview",
    },
    {
      id: "work-campaigns",
      label: "Campaigns",
      icon: Megaphone,
      href: inProject ? "#campaigns" : `${base}?section=campaigns`,
      onClick: projectViewClick("campaigns"),
      active: inProject
        ? !overlayActive && (activeProjectView === "campaigns" || activeProjectView === "campaign")
        : sec === "campaigns",
      group: "work",
      testId: "nav-work-campaigns",
      railTestId: "rail-work-campaigns",
    },
    {
      id: "work-content-library",
      label: "Content Library",
      icon: BookOpenIcon,
      href: `${sectionBase}?section=content-library`,
      active: sec === "content-library",
      group: "work",
      testId: "nav-work-content-library",
      railTestId: "rail-work-content-library",
    },
    {
      id: "company-schedule",
      label: "Schedule",
      icon: CalendarDays,
      href: `${sectionBase}?section=schedule`,
      active:
        (!inProject && sec === "schedule") ||
        (!!inProject && (sec === "schedule" || (!overlayActive && activeProjectView === "schedule"))),
      group: "work",
      testId: "nav-company-schedule",
      railTestId: "rail-company-schedule",
    },
    {
      id: "work-conversations",
      label: "Customer Inbox",
      icon: Headset,
      href: inProject ? "#conversations" : `${base}?section=conversations`,
      onClick: projectViewClick("conversations"),
      active: inProject ? !overlayActive && activeProjectView === "conversations" : sec === "conversations",
      badge: unreadConversations && unreadConversations > 0 ? unreadConversations : undefined,
      badgeTone: "danger",
      dot: Boolean(unreadConversations && unreadConversations > 0),
      group: "work",
      testId: "nav-work-conversations",
      railTestId: "rail-work-conversations",
    },
    {
      id: "work-leads",
      label: "Leads",
      icon: ContactRound,
      href: inProject ? "#leads" : `${base}?section=leads`,
      onClick: projectViewClick("leads"),
      active: inProject ? !overlayActive && activeProjectView === "leads" : sec === "leads",
      group: "work",
      testId: "nav-work-leads",
      railTestId: "rail-work-leads",
    },

    // AI ENGINE — identical at Company & Project
    {
      id: "company-workflows",
      label: "Workflows",
      icon: WorkflowIcon,
      href: `${sectionBase}?section=workflows`,
      active: sec === "workflows",
      group: "engine",
      testId: "nav-company-workflows",
      railTestId: "rail-company-workflows",
    },
    {
      id: "company-agents",
      label: "Agent Team",
      icon: BotIcon,
      href: `${sectionBase}?section=agents`,
      active: sec === "agents",
      group: "engine",
      testId: "nav-company-agents",
      railTestId: "rail-agent-team",
    },
    {
      id: "company-runs",
      label: "Activity Log",
      icon: ActivityIcon,
      href: `${sectionBase}?section=runs`,
      active: sec === "runs",
      badge: runsBadge,
      badgeTone: "muted",
      group: "engine",
      testId: "nav-company-runs",
      railTestId: "rail-company-runs",
    },
  ]

  // RESOURCES — shared resources (Media Assets, Brand Kit), zero duplication
  if (inProject || hasAssets) {
    items.push({
      id: "company-assets",
      label: "Media Assets",
      icon: ImagesIcon,
      href: inProject ? "#assets" : `${base}?library=assets`,
      onClick: projectViewClick("assets"),
      active: inProject
        ? !overlayActive &&
          (activeProjectView === "assets" ||
            activeProjectView === "attached-assets" ||
            activeProjectView === "company-assets" ||
            !!activeAssets)
        : !!activeAssets || sec === "assets",
      group: "resources",
      testId: "nav-company-assets",
      railTestId: "rail-company-assets",
    })
  }

  items.push(
    {
      id: "company-brand",
      label: "Brand Kit",
      icon: PaletteIcon,
      href: inProject ? "#brand" : `${base}?section=brand`,
      onClick: projectViewClick("brand"),
      active: inProject ? !overlayActive && activeProjectView === "brand" : sec === "brand",
      group: "resources",
      testId: "nav-company-brand",
      railTestId: "rail-company-brand",
    },
    {
      id: "company-brain",
      label: "Brain",
      icon: BrainIcon,
      href: inProject ? "#knowledge" : `${sectionBase}?section=brain`,
      onClick: projectViewClick("knowledge"),
      active: inProject ? !overlayActive && activeProjectView === "knowledge" : sec === "brain",
      badge: brainBadge,
      badgeTone: "muted",
      group: "engine",
      testId: "nav-company-brain",
      railTestId: "rail-company-brain",
    },
  )

  // SETTINGS — Channels & Connectors (canonical), Project Settings (project-only), plus Org Admin items
  const showProjectAdmin = Boolean(inProject && (canManageProject ?? org.canCreate))
  if (inProject) {
    if (showProjectAdmin) {
      items.push(
        {
          id: "company-connectors",
          label: "Channels & Connectors",
          icon: PlugIcon,
          href: "#connections",
          onClick: projectViewClick("connections"),
          active:
            (!overlayActive && (activeProjectView === "connections" || activeProjectView === "widget")) ||
            sec === "connectors",
          badge: connectorsBadge && connectorsBadge > 0 ? connectorsBadge : undefined,
          badgeTone: "danger",
          dot: Boolean(connectorsAlertDot) || (connectorsBadge ?? 0) > 0,
          group: "settings",
          testId: "nav-company-connectors",
          railTestId: "rail-company-connectors",
        },
        {
          id: "project-settings",
          label: "Project Settings",
          icon: SettingsIcon,
          href: "#project-settings",
          onClick: projectViewClick("project-settings"),
          active: !overlayActive && activeProjectView === "project-settings",
          group: "settings",
          testId: "nav-project-settings",
          railTestId: "rail-project-settings",
        },
      )
    }
  } else if (org.canCreate) {
    items.push({
      id: "company-connectors",
      label: "Channels & Connectors",
      icon: PlugIcon,
      href: `${sectionBase}?section=connectors`,
      active: sec === "connectors",
      badge: connectorsBadge && connectorsBadge > 0 ? connectorsBadge : undefined,
      badgeTone: "danger",
      dot: Boolean(connectorsAlertDot) || (connectorsBadge ?? 0) > 0,
      group: "settings",
      testId: "nav-company-connectors",
      railTestId: "rail-company-connectors",
    })
  }

  if (org.canCreate) {
    items.push(
      {
        id: "company-people",
        label: "People",
        icon: UsersIcon,
        href: `${sectionBase}?section=people`,
        active: sec === "people",
        group: "settings",
        testId: "nav-company-people",
        railTestId: "rail-company-people",
      },
      {
        id: "company-projects",
        label: "Projects",
        icon: FolderKanbanIcon,
        href: `${sectionBase}?section=projects`,
        active: sec === "projects",
        group: "settings",
        testId: "nav-company-projects",
        railTestId: "rail-company-projects",
      },
      {
        id: "company-billing",
        label: "Usage & Billing",
        icon: CreditCardIcon,
        href: `${sectionBase}?section=billing`,
        active: sec === "billing",
        group: "settings",
        testId: "nav-company-billing",
        railTestId: "rail-company-billing",
      },
    )
  }

  return items
}

/** Unified zero-duplication sidebar for both Company and Project scopes (Expanded + Collapsed Rail). */
export function DashboardNav({
  label,
  org,
  collapsed = false,
  onNavigate,
  onCompanyNavigate,
  companyItems,
  activeAgentId,
  projectLabel,
  projectSlug,
  footer,
  children,
}: {
  label: string
  org?: Company
  collapsed?: boolean
  onNavigate?: () => void
  onCompanyNavigate?: (href: string) => void
  companyItems: DashboardNavItem[]
  activeAgentId?: string | null
  projectLabel?: string
  projectSlug?: string
  footer?: React.ReactNode
  children?: React.ReactNode
}) {
  const hasProject = Boolean(projectLabel || projectSlug || (children !== undefined && children !== null && children !== false))

  const settingsItems = companyItems.filter((item) => item.group === "settings")
  const hasActiveSettings = settingsItems.some((item) => item.active)

  // At Company level, Agent Team mascots start expanded; inside a Project they start collapsed.
  const [automationFolded, setAutomationFolded] = React.useState(!companyItems.some(item => item.active && ["company-brain", "company-workflows", "company-runs"].includes(item.id)))
  const [agentsFolded, setAgentsFolded] = React.useState(hasProject)
  // Settings starts collapsed by default unless an item inside is currently active.
  const [settingsFolded, setSettingsFolded] = React.useState(!hasActiveSettings)

  const handleCompanyLink = (item: { href?: string; onClick?: (e?: React.MouseEvent) => void }) => (e?: React.MouseEvent) => {
    item.onClick?.(e)
    if (e?.defaultPrevented) {
      onNavigate?.()
      return
    }
    if (item.href && onCompanyNavigate && !item.href.startsWith("#")) {
      if (e && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
        e.preventDefault()
        onCompanyNavigate(item.href)
      }
    }
    onNavigate?.()
  }

  const orgSlug = org?.slug ?? ""
  const agentSectionBase = orgSlug
    ? hasProject && projectSlug
      ? `/${orgSlug}/${projectSlug}`
      : `/${orgSlug}`
    : ""

  const workspaceItems = companyItems.filter((item) => item.group === "workspace")
  const workItems = companyItems.filter((item) => item.group === "work")
  const brainItem = companyItems.find(item=>item.id==="company-brain")
  const workflowsItem = companyItems.find((item) => item.id === "company-workflows")
  const agentsItem = companyItems.find((item) => item.id === "company-agents")
  const runsItem = companyItems.find((item) => item.id === "company-runs")
  const resourceItems = companyItems.filter((item) => item.group === "resources").sort((a,b) => Number(a.id === "company-assets") - Number(b.id === "company-assets"))
  const customers = workItems.filter(item => ["work-conversations", "work-leads"].includes(item.id))

  const personal = <AssistantSidebar collapsed={collapsed} close={onNavigate} />

  const agentFlyoutItems: RailFlyoutItem[] = FIXED_AGENT_TEAM.map((member) => {
    const href = agentSectionBase ? `${agentSectionBase}?section=agents&agent=${member.id}` : "#agents"
    return {
      id: `agent-${member.id}`,
      label: member.name,
      pill: member.shortRole,
      href,
      active: !!agentsItem?.active && activeAgentId === member.id,
      avatar: <AgentArt id={member.id} size={20} />,
      onClick: handleCompanyLink({ href }),
      testId: `rail-agent-${member.id}`,
    }
  })

  const settingsFlyoutItems: RailFlyoutItem[] = settingsItems.map((item) => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    href: item.href,
    badge: item.badge,
    active: !!item.active,
    onClick: handleCompanyLink(item),
    testId: item.testId,
  }))

  const settingsHasAlert = settingsItems.some((item) => Boolean(item.dot) || (item.badge ?? 0) > 0)

  if (collapsed) {
    return (
      <nav
        aria-label={label}
        data-testid="collapsed-rail"
        className="flex h-full w-full flex-col items-center gap-1 overflow-y-auto overscroll-contain bg-card px-2 py-3 [scrollbar-width:none]"
      >
        {/* Top: Pin + Approvals & Tasks */}
        <div role="group" aria-label="Workspace" className="flex shrink-0 flex-col items-center gap-0.5">
          {personal}
          {workspaceItems.map((item) => (
            <RailFlyout
              key={item.id}
              label={item.label}
              mode="label"
              icon={item.icon}
              href={item.href}
              active={!!item.active}
              badge={item.badge}
              badgeTone={item.badgeTone ?? "danger"}
              onClick={handleCompanyLink(item)}
              testId={item.railTestId ?? `rail-${item.id}`}
            />
          ))}
        </div>

        {[
          {label:"Marketing", items:workItems.filter(item=>!customers.includes(item))},
          {label:"Customers", items:customers},
          {label:"Brand & Team", items:resourceItems},
          {label:"AI Engine", items:[brainItem, workflowsItem, runsItem]},
        ].map(group=><React.Fragment key={group.label}>
          <div className="my-1.5 h-px w-8 shrink-0 bg-border" />
          <div role="group" aria-label={group.label} className="flex shrink-0 flex-col items-center gap-0.5">
            {group.items.map(item=>item && (
              <RailFlyout key={item.id} label={item.label} mode="label" icon={item.icon}
                href={item.href} active={!!item.active} badge={item.badge} dot={item.dot}
                badgeTone={item.badgeTone ?? "muted"} onClick={handleCompanyLink(item)}
                testId={item.railTestId ?? `rail-${item.id}`}/>
            ))}
          {group.label === "Brand & Team" && agentsItem && (
            <RailFlyout
              label="Agent Team"
              mode="group"
              icon={BotIcon}
              header="Agent Team"
              count={FIXED_AGENT_TEAM.length}
              headerAction={{
                label: "View all →",
                href: agentsItem.href,
                onClick: handleCompanyLink(agentsItem),
              }}
              items={agentFlyoutItems}
              active={!!agentsItem.active}
              hasSubmenu
              href={agentsItem.href}
              onClick={handleCompanyLink(agentsItem)}
              testId="rail-agent-team"
            />
          )}

          </div>
        </React.Fragment>)}

        {/* SETTINGS */}
        {settingsFlyoutItems.length > 0 && (
          <>
            <div className="my-1.5 h-px w-8 shrink-0 bg-border" />
            <div role="group" aria-label="Settings" className="flex shrink-0 flex-col items-center gap-0.5">
              <RailFlyout
                label="Settings"
                mode="group"
                icon={SettingsIcon}
                header="Settings"
                items={settingsFlyoutItems}
                active={hasActiveSettings}
                dot={settingsHasAlert}
                hasSubmenu
                testId="rail-settings"
              />
            </div>
          </>
        )}
      </nav>
    )
  }

  return (
    <nav
      aria-label={label}
      className="flex h-full w-full min-h-0 flex-col bg-card [&_:focus-visible]:outline-2 [&_:focus-visible]:-outline-offset-2 [&_:focus-visible]:outline-primary [&_.text-faint]:text-[#656975]"
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 [scrollbar-gutter:stable] [scrollbar-width:thin]">
        {/* Top (Personal / Action Queue — no section header) */}
        <div role="group" aria-label="Workspace" data-testid="sidebar-zone-workspace" className="pt-2">
          {personal}
          {workspaceItems.length > 0 && (
            <div className={cn("flex flex-col gap-0.5", personal && "mt-1.5")}>
              {workspaceItems.map((item) => (
                <Item
                  key={item.id}
                  icon={item.icon}
                  label={item.label}
                  href={item.href}
                  active={!!item.active}
                  badge={item.badge}
                  badgeTone={item.badgeTone ?? "danger"}
                  onClick={handleCompanyLink(item)}
                  testId={item.testId}
                />
              ))}
            </div>
          )}
        </div>

        {/* Section 1: WORK (identical at Company & Project; full-width left-aligned project context row inside Project) */}
        {workItems.length > 0 && (
          <div
            className="mt-3 border-t pt-3"
            role="group"
            aria-label="Marketing"
            data-testid="sidebar-zone-work"
          >
            <div className="mb-1.5 truncate px-2.5 text-[11px] font-semibold tracking-wider text-faint uppercase">
              Marketing
            </div>
            {projectLabel && (
              <div
                data-testid="sidebar-work-project-chip"
                title={projectLabel}
                className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-border/75 bg-muted/50 px-2.5 py-1.5 text-[11.5px] font-medium text-foreground/85"
              >
                <FolderIcon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">{projectLabel}</span>
              </div>
            )}
            <div className="flex flex-col gap-0.5">
              {workItems.filter(item => !customers.includes(item)).map((item) => (
                <Item
                  key={item.id}
                  icon={item.icon}
                  label={item.label}
                  href={item.href}
                  active={!!item.active}
                  badge={item.badge}
                  badgeTone={item.badgeTone ?? "danger"}
                  onClick={handleCompanyLink(item)}
                  testId={item.testId}
                />
              ))}
            </div>
          </div>
        )}

        {customers.length > 0 && (
          <div
            className="mt-3 border-t pt-3"
            role="group"
            aria-label="Customers"
            data-testid="sidebar-zone-customers"
          >
            <div className="mb-1.5 truncate px-2.5 text-[11px] font-semibold tracking-wider text-faint uppercase">
              Customers
            </div>
            <div className="flex flex-col gap-0.5">
              {customers.map((item) => (
                <Item
                  key={item.id}
                  icon={item.icon}
                  label={item.label}
                  href={item.href}
                  active={!!item.active}
                  badge={item.badge}
                  badgeTone={item.badgeTone ?? "muted"}
                  onClick={handleCompanyLink(item)}
                  testId={item.testId}
                />
              ))}
            </div>
          </div>
        )}
        {resourceItems.length > 0 && (
          <div
            className="mt-3 border-t pt-3"
            role="group"
            aria-label="Brand &amp; Team"
            data-testid="sidebar-zone-resources"
          >
            <div className="mb-1.5 truncate px-2.5 text-[11px] font-semibold tracking-wider text-faint uppercase">
              Brand &amp; Team
            </div>
            <div className="flex flex-col gap-0.5">
              {resourceItems.map((item) => (
                <Item
                  key={item.id}
                  icon={item.icon}
                  label={item.label}
                  href={item.href}
                  active={!!item.active}
                  badge={item.badge}
                  badgeTone={item.badgeTone ?? "muted"}
                  onClick={handleCompanyLink(item)}
                  testId={item.testId}
                />
              ))}
            {agentsItem && (
              <>
                <div className="flex h-8 items-center gap-0.5">
                  <a
                    href={agentsItem.href}
                    onClick={handleCompanyLink(agentsItem)}
                    aria-current={agentsItem.active && !activeAgentId ? "page" : undefined}
                    data-testid={agentsItem.testId ?? "nav-company-agents"}
                    className={cn(
                      "flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] font-medium transition-colors",
                      agentsItem.active && !activeAgentId
                        ? IS_RELEASE
                          ? "bg-accent text-foreground"
                          : "bg-[#fce8eb] text-primary"
                        : agentsItem.active
                          ? "text-primary hover:bg-accent"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground",
                    )}
                  >
                    <BotIcon className="size-[17px] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">Agent Team</span>
                    <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10.5px] font-semibold text-muted-foreground tabular-nums">
                      {FIXED_AGENT_TEAM.length}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setAgentsFolded((f) => !f)}
                    aria-expanded={!agentsFolded}
                    aria-label={`${agentsFolded ? "Show" : "Hide"} Agent Team`}
                    data-testid="nav-agent-team-toggle"
                    className="grid size-7 shrink-0 place-items-center rounded-md text-faint outline-none! focus:shadow-none! focus-visible:ring-2! focus-visible:ring-zinc-300! transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <ChevronRightIcon
                      aria-hidden="true"
                      className={cn("size-3.5 motion-safe:transition-transform", !agentsFolded && "rotate-90")}
                    />
                  </button>
                </div>
                {!agentsFolded && (
                  <ul className="mb-1 flex flex-col gap-px" data-testid="nav-agent-team-list">
                    {FIXED_AGENT_TEAM.map((member) => {
                      const href = agentSectionBase ? `${agentSectionBase}?section=agents&agent=${member.id}` : "#agents"
                      const isMemberActive = !!agentsItem.active && activeAgentId === member.id
                      return (
                        <li key={member.id}>
                          <a
                            href={href}
                            onClick={handleCompanyLink({ href })}
                            aria-current={isMemberActive ? "page" : undefined}
                            data-testid={`nav-agent-${member.id}`}
                            className={cn(
                              "flex h-8 w-full items-center gap-2 rounded-lg pr-2 pl-[30px] text-[13px] font-medium transition-colors",
                              isMemberActive
                                ? "bg-[#fce8eb] text-primary"
                                : "text-muted-foreground hover:bg-accent hover:text-foreground",
                            )}
                          >
                            <span className="shrink-0 overflow-hidden rounded-full">
                              <AgentArt id={member.id} size={20} />
                            </span>
                            <span className="min-w-0 flex-1 truncate">{member.name}</span>
                            <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10.5px] font-medium text-muted-foreground">
                              {member.shortRole}
                            </span>
                          </a>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </>
            )}

            </div>
          </div>
        )}

        <div className="mt-3 border-t pt-1" role="group" aria-label="AI Engine" data-testid="sidebar-zone-engine">
          <SectionHead label="AI Engine" icon={WorkflowIcon} folded={automationFolded} onFold={() => setAutomationFolded(f => !f)} />
          {!automationFolded && [brainItem, workflowsItem, runsItem].map(item => item && (
            <Item indent={30} key={item.id} icon={item.icon} label={item.label} href={item.href} active={!!item.active}
              badge={item.badge} badgeTone="muted" onClick={handleCompanyLink(item)} testId={item.testId} />
          ))}
        </div>

        {/* Section 4: SETTINGS (collapsible, collapsed by default unless an item inside is active) */}
        {settingsItems.length > 0 && (
          <div
            className="mt-2 border-t pt-1"
            role="group"
            aria-label="Settings"
            data-testid="sidebar-zone-settings"
          >
            <SectionHead
              label="Settings"
              icon={SettingsIcon}
              folded={settingsFolded}
              alertDot={settingsFolded && settingsHasAlert}
              onFold={() => setSettingsFolded((f) => !f)}
            />
            {!settingsFolded && (
              <div className="flex flex-col gap-0.5">
                {settingsItems.map((item) => (
                  <Item
                    key={item.id}
                    indent={30}
                    icon={item.icon}
                    label={item.label}
                    href={item.href}
                    active={!!item.active}
                    badge={item.badge}
                    badgeTone={item.badgeTone}
                    onClick={handleCompanyLink(item)}
                    testId={item.testId}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {children}
      </div>
      {footer}
    </nav>
  )
}

export function SectionHead({
  label,
  icon: Icon,
  count,
  alertDot,
  folded,
  onFold,
  onOpen,
  href,
  active,
  current,
}: {
  label: string
  icon: React.ElementType
  count?: number
  alertDot?: boolean
  folded: boolean
  onFold: () => void
  onOpen?: (e?: React.MouseEvent) => void
  href?: string
  current?: boolean
  active?: boolean
}) {
  const heading = (
    <span className="flex min-w-0 items-center gap-2.5 text-[11.5px] font-semibold tracking-wide uppercase">
      <Icon aria-hidden="true" className="size-[17px] shrink-0" />
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{label}</span>
        {count !== undefined && (
          <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10.5px] font-semibold text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
        {alertDot && (
          <span
            aria-label="Needs attention"
            data-testid={`section-alert-${label.toLowerCase().replace(/\s+/g, "-")}`}
            className="size-1.5 shrink-0 rounded-full bg-primary"
          />
        )}
      </span>
    </span>
  )

  const linkClass = cn(
    "flex h-full min-w-0 flex-1 items-center rounded-md pl-2.5 text-left transition-colors",
    active ? (IS_RELEASE ? "text-foreground" : "text-primary") : "text-faint hover:bg-accent hover:text-foreground",
  )

  return (
    <div className="mt-1.5 mb-0.5 flex h-7 items-center gap-1 pr-0.5">
      {onOpen &&
        (href ? (
          <a
            href={href}
            onClick={onOpen}
            aria-current={current ? "page" : undefined}
            title={`All ${label.toLowerCase()}`}
            className={linkClass}
          >
            {heading}
          </a>
        ) : (
          <button
            type="button"
            onClick={onOpen}
            aria-current={current ? "page" : undefined}
            title={`All ${label.toLowerCase()}`}
            className={linkClass}
          >
            {heading}
          </button>
        ))}
      <button
        type="button"
        onClick={onFold}
        aria-expanded={!folded}
        aria-label={`${folded ? "Show" : "Hide"} ${label}`}
        className={cn(
          "flex h-full items-center rounded-md text-left outline-none! focus:shadow-none! focus-visible:ring-2! focus-visible:ring-zinc-300! text-faint transition-colors hover:bg-accent hover:text-foreground",
          onOpen ? "shrink-0" : "w-full justify-between gap-1 pl-2.5",
        )}
      >
        {!onOpen && heading}
        <span className="grid size-7 shrink-0 place-items-center">
          <ChevronRightIcon
            aria-hidden="true"
            className={cn("size-3.5 motion-safe:transition-transform", !folded && "rotate-90")}
          />
        </span>
      </button>
    </div>
  )
}

/** One sidebar row. `indent` moves the icon and label together while the button keeps its full-width hit area. */
export function Item({
  icon: Icon,
  label,
  active,
  onClick,
  href,
  badge,
  badgeTone = "warning",
  soon,
  indent,
  testId,
}: {
  icon: React.ElementType
  label: string
  active: boolean
  onClick?: (e?: React.MouseEvent) => void
  href?: string
  badge?: number
  badgeTone?: "danger" | "warning" | "muted"
  soon?: boolean
  indent?: number
  testId?: string
}) {
  const className = cn(
    "flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] font-medium transition-colors",
    soon
      ? "cursor-not-allowed text-faint"
      : active
        ? IS_RELEASE
          ? "bg-accent text-foreground"
          : "bg-[#fce8eb] text-primary"
        : "text-muted-foreground hover:bg-accent hover:text-foreground",
  )
  const style = indent === undefined ? undefined : { paddingLeft: indent }
  const badgeClass =
    badgeTone === "danger"
      ? "bg-[#fce8eb] text-primary"
      : badgeTone === "muted"
        ? "bg-muted text-muted-foreground"
        : "bg-warning-soft text-warning"

  const content = (
    <>
      <Icon className="size-[17px] shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {soon && (
        <span className="ml-auto rounded-full bg-muted px-1.5 text-[10.5px] font-semibold text-muted-foreground">
          Soon
        </span>
      )}
      {!!badge && (
        <span className={cn("ml-auto shrink-0 rounded-full px-1.5 text-[11px] font-semibold tabular-nums", badgeClass)}>
          {badge}
        </span>
      )}
    </>
  )
  if (href) {
    return (
      <a
        href={href}
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        title={soon ? `${label} · Coming soon` : undefined}
        style={style}
        data-testid={testId}
        className={className}
      >
        {content}
      </a>
    )
  }
  return (
    <button
      type="button"
      onClick={soon ? undefined : onClick}
      disabled={soon}
      aria-current={active ? "page" : undefined}
      title={soon ? `${label} · Coming soon` : undefined}
      style={style}
      data-testid={testId}
      className={className}
    >
      {content}
    </button>
  )
}

export function RailButton({
  label,
  icon: Icon,
  active,
  onClick,
  href,
  outlined,
  dot,
  badge,
  badgeTone = "danger",
  soon,
  testId,
}: {
  label: string
  icon: React.ElementType
  active: boolean
  onClick?: () => void
  href?: string
  outlined?: boolean
  dot?: boolean
  badge?: number
  badgeTone?: "danger" | "muted"
  soon?: boolean
  testId?: string
}) {
  return (
    <RailFlyout
      label={label}
      mode="label"
      icon={Icon}
      active={active}
      onClick={onClick}
      href={href}
      outlined={outlined}
      dot={dot}
      badge={badge}
      badgeTone={badgeTone}
      soon={soon}
      testId={testId}
    />
  )
}
