"use client"

import Image from "next/image"
import { CompanyContext, ProjectSwitcher } from "./project-switcher"
import * as React from "react"
import {
  ActivityIcon,
  BellIcon,
  ClipboardListIcon,
  ImagesIcon,
  BotIcon,
  RocketIcon,
  ChevronRightIcon,
  CalendarDays,
  CheckSquareIcon,
  ListChecks,
  ListTodoIcon,
  MessageSquareIcon,
  PanelLeftIcon,
  PlugIcon,
  PaletteIcon,
  BrainIcon,
  MessageCircleIcon,
  ScrollTextIcon,
  SearchIcon,
  UsersIcon,
  MessagesSquareIcon,
  WalletIcon,
  WorkflowIcon,
  PlusIcon,
  SettingsIcon,
  UserRoundIcon,
  PlayIcon,
  RotateCcwIcon,
} from "lucide-react"
import { usePanelRef } from "react-resizable-panels"
import { useStore, View, RightPanel } from "@/lib/store"
import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { SidePanel } from "./side-panel"
import { useAssistant } from "../assistant/state"
import { LeftNav } from "./left-nav"
import { Dashboard } from "./dashboard"
import { AgentSheet } from "@/components/agent-sheet"
import { useWindowWidth } from "@/lib/use-size"
import { IS_MOCK, useCampaignOverview, useInbox } from "@/lib/data"
import { useComments } from "@/lib/data/comments"
import { TaskDrawer } from "@/components/task-drawer"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useChatList, useSelectedChatId } from "@/lib/data/chats"
import { ACCOUNT_HREF, IS_RELEASE, isViewVisible, showsCrewTools } from "@/lib/release"
import { AccountMenu } from "./account-menu"
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command"
import { AGENTS } from "@/lib/mock"
import { navigateWebsite } from "@/components/views/website-agents/routes"
import { useWebsiteAgent } from "@/lib/data/website-agents"
import { useUnreadConversations } from "@/components/views/conversations/use-project"
import { canEditContent } from "@/lib/project-settings"
import type { Company } from "@/lib/entry-path"

export const NAV: { id: View; label: string; icon: React.ElementType; group?: string; sub?: boolean; soon?: boolean }[] = [
  { id: "inbox", label: "Approvals & Tasks", icon: ListChecks },
  { id: "schedule", label: "Schedule", icon: CalendarDays },
  { id: "chats", label: "Project chats", icon: MessageSquareIcon },
  { id: "campaigns", label: "Campaigns", icon: RocketIcon },
  { id: "conversations", label: "Conversations", icon: MessagesSquareIcon },
  { id: "leads", label: "Leads", icon: UsersIcon },
  { id: "overview", label: "Project Overview", icon: ClipboardListIcon },
  { id: "assets", label: "Project Assets", icon: ImagesIcon },
  { id: "company-assets", label: "Company Assets", icon: ImagesIcon },
  { id: "agents", label: "Agents", icon: BotIcon, group: "Setup" },
  { id: "workflows", label: "Workflows", icon: WorkflowIcon, group: "Setup" },
  { id: "widget", label: "Website chat", icon: MessageCircleIcon, group: "Setup" },
  { id: "knowledge", label: "Company brain", icon: BrainIcon, group: "Setup" },
  { id: "brand", label: "Brand kit", icon: PaletteIcon, group: "Setup" },
  { id: "connections", label: "Connections", icon: PlugIcon, group: "Setup" },
]

export const VIEW_LABEL: Record<View, string> = {
  home: "My assistant",
  workspace: "Chat · Book launch",
  chats: "Project chats",
  campaigns: "Campaigns",
  campaign: "Book launch · Jan 15",
  inbox: "Approvals & Tasks",
  schedule: "Schedule",
  leads: "Leads",
  conversations: "Conversations",
  agents: "Agents",
  workflows: "Workflows",
  connections: "Connections",
  overview: "Project Overview",
  assets: "Project Assets",
  "attached-assets": "Attached assets",
  "company-assets": "Company Assets",
  brand: "Brand kit",
  knowledge: "Company brain",
  widget: "Website chat",
  browser: "Browser QA",
  "website-agents": "Website assistants",
  account: "Account",
  "project-settings": "Project settings",
}

function useShortcuts(toggleDrawer?: () => void) {
  const { setCmdOpen, setNavOpen, navOpen, setRightPanel, rightPanel, setView } = useStore()
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === "k") {
        e.preventDefault()
        setCmdOpen(true)
      } else if (mod && k === "b") {
        e.preventDefault()
        if (toggleDrawer) toggleDrawer()
        else setNavOpen(!navOpen)
      } else if (mod && e.key === "." && showsCrewTools()) {
        e.preventDefault()
        setRightPanel(rightPanel ? null : "activity")
      } else if (mod && e.shiftKey && k === "o" && !IS_RELEASE) {
        e.preventDefault()
        setView("home")
      }
    }
    window.addEventListener("keydown", on)
    return () => window.removeEventListener("keydown", on)
  }, [toggleDrawer, setCmdOpen, setNavOpen, navOpen, setRightPanel, rightPanel, setView])
}

function useProjectShortcuts() {
  const { setRightPanel, rightPanel, setView } = useStore()
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && e.key === "." && showsCrewTools()) {
        e.preventDefault()
        setRightPanel(rightPanel ? null : "activity")
      } else if (mod && e.shiftKey && k === "o" && !IS_RELEASE) {
        e.preventDefault()
        setView("home")
      }
    }
    window.addEventListener("keydown", on)
    return () => window.removeEventListener("keydown", on)
  }, [rightPanel, setRightPanel, setView])
}

/** The side panel's width after a double-click on its handle (its default size is 0: closed). */
const SIDE_DEFAULT = "360px"

export type AppShellProps = {
  children: React.ReactNode
  org?: Company
  orgs?: Company[]
  projectId?: string
}

export function AppShell(props: AppShellProps) {
  if (IS_RELEASE) return <ReleaseAppShell>{props.children}</ReleaseAppShell>
  return <ProjectController {...props} />
}

function ReleaseAppShell({ children }: { children: React.ReactNode }) {
  const { rightPanel, setRightPanel } = useStore()
  const sideRef = usePanelRef()
  const w = useWindowWidth()
  const drawerNav = w < 1024
  const miniRail = w >= 768 && w < 1024
  const sideOverlay = w < 1280
  const [drawer, setDrawer] = React.useState(false)
  useShortcuts()

  React.useEffect(() => {
    const p = sideRef.current
    if (!p) return
    if (rightPanel && !sideOverlay) p.expand()
    else p.collapse()
  }, [rightPanel, sideRef, sideOverlay])

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh flex-col overflow-hidden">
        <ReleaseTopBar onMenu={drawerNav ? () => setDrawer(true) : undefined} />
        <div className="flex min-h-0 flex-1">
          {miniRail && <LeftNav forceCollapsed />}
          {drawerNav ? (
            <Sheet open={drawer} onOpenChange={setDrawer}>
              <SheetContent side="left" className="w-[260px] p-0 sm:max-w-[260px]" showCloseButton={false}>
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <LeftNav forceOpen onNavigate={() => setDrawer(false)} />
              </SheetContent>
            </Sheet>
          ) : (
            <LeftNav />
          )}
          {/* Keep the active view mounted as the side panel switches between docked and overlay. */}
          <ResizablePanelGroup orientation="horizontal" className="min-w-0 flex-1">
            <ResizablePanel id="main" minSize="45%" className="min-w-0">
              <main className="h-full min-h-0 overflow-hidden">{children}</main>
            </ResizablePanel>
            <ResizableHandle disabled={sideOverlay} aria-label="Resize side panel"
              onReset={() => sideRef.current?.resize(SIDE_DEFAULT)}
              className={cn(sideOverlay ? "hidden" : !rightPanel && "pointer-events-none opacity-0")} />
            <ResizablePanel
              id="side"
              panelRef={sideRef}
              defaultSize="0%"
              minSize="300px"
              maxSize="40%"
              collapsible
              collapsedSize="0%"
              onResize={(size) => {
                if (!sideOverlay && size.asPercentage === 0 && rightPanel) setRightPanel(null)
              }}
              className="min-w-0"
            >
              {!sideOverlay && rightPanel && <SidePanel />}
            </ResizablePanel>
          </ResizablePanelGroup>
          {sideOverlay && (
            <Sheet open={!!rightPanel} onOpenChange={(o) => !o && setRightPanel(null)}>
              <SheetContent side="right" className="w-[380px] max-w-[92vw] p-0 sm:max-w-[380px]" showCloseButton={false}>
                <SheetTitle className="sr-only">Side panel</SheetTitle>
                <SidePanel />
              </SheetContent>
            </Sheet>
          )}
          {showsCrewTools() && <RightRail />}
        </div>
        <ReleaseCommandMenu />
        <AgentSheet />
        <TaskDrawer />
      </div>
    </TooltipProvider>
  )
}

function ProjectController({ children, org: orgProp, orgs = [], projectId }: AppShellProps) {
  const contextOrg = React.useContext(CompanyContext)
  const org = orgProp ?? contextOrg
  const allOrgs = org ? (orgs.some((o) => o.id === org.id) ? orgs : [org, ...orgs]) : orgs
  const { rightPanel, setRightPanel, cmdOpen, setCmdOpen, view, setView } = useStore()
  const sideRef = usePanelRef()
  const w = useWindowWidth()
  const sideOverlay = w < 1280
  const campaignName = useCampaignName()
  const chatLabel = useChatLabel()
  const unreadConversations = useUnreadConversations()
  useProjectShortcuts()

  React.useEffect(() => {
    const p = sideRef.current
    if (!p) return
    if (rightPanel && !sideOverlay) p.expand()
    else p.collapse()
  }, [rightPanel, sideRef, sideOverlay])

  if (!org || !projectId) return <>{children}</>
  const admin = org.projects.some(p=>p.id===projectId&&["owner","admin"].includes(p.role))
  const subtitle =
    view === "campaign"
      ? campaignName
      : view === "workspace" && chatLabel
        ? chatLabel
        : view === "inbox"
          ? "Approvals & Tasks"
          : view === "knowledge" && !IS_RELEASE
            ? "Project Brain"
            : VIEW_LABEL[view]

  return (
    <Dashboard
      org={org}
      orgs={allOrgs}
      project={{
        id: projectId,
        view,
        subtitle,
        actions: <CrewActions />,
        admin,
        unreadConversations,
        settings: admin ? () => setView("project-settings") : undefined,
        onOpenHome: () => setView("home"),
        onSelectView: (nextView) => setView(nextView),
        commandOpen: cmdOpen,
        setCommandOpen: setCmdOpen,
        commands: (onOpenChange) => <ProjectCommands admin={admin} onOpenChange={onOpenChange} />,
        tools: (
          <>
            {showsCrewTools() && <RightRail />}
            <AgentSheet />
            <TaskDrawer />
          </>
        ),
      }}
    >
      {/* Keep the active view mounted as the side panel switches between docked and overlay. */}
      <ResizablePanelGroup orientation="horizontal" className="min-w-0 flex-1">
        <ResizablePanel id="main" minSize="45%" className="min-w-0">
          <div className="h-full min-h-0 overflow-hidden">{children}</div>
        </ResizablePanel>
        <ResizableHandle disabled={sideOverlay} aria-label="Resize side panel"
          onReset={() => sideRef.current?.resize(SIDE_DEFAULT)}
          className={cn(sideOverlay ? "hidden" : !rightPanel && "pointer-events-none opacity-0")} />
        <ResizablePanel
          id="side"
          panelRef={sideRef}
          defaultSize="0%"
          minSize="300px"
          maxSize="40%"
          collapsible
          collapsedSize="0%"
          onResize={(size) => {
            if (!sideOverlay && size.asPercentage === 0 && rightPanel) setRightPanel(null)
          }}
          className="min-w-0"
        >
          {!sideOverlay && rightPanel && <SidePanel />}
        </ResizablePanel>
      </ResizablePanelGroup>
      {sideOverlay && (
        <Sheet open={!!rightPanel} onOpenChange={(o) => !o && setRightPanel(null)}>
          <SheetContent side="right" className="w-[380px] max-w-[92vw] p-0 sm:max-w-[380px]" showCloseButton={false}>
            <SheetTitle className="sr-only">Side panel</SheetTitle>
            <SidePanel />
          </SheetContent>
        </Sheet>
      )}
    </Dashboard>
  )
}

/** The campaign's own name in live mode ("Campaign" until one exists); the prototype label in mock mode. */
function useCampaignName(): string {
  const overview = useCampaignOverview()
  if (IS_MOCK) return VIEW_LABEL.campaign
  return overview.name || "Campaign"
}

/** The breadcrumb in a chat (#135): live, "Chat · <title>" instead of the prototype's label. */
function useChatLabel(): string | null {
  const chats = useChatList()
  const chatId = useSelectedChatId()
  if (IS_MOCK) return null
  const title = chats.find((c) => c.id === chatId)?.title ?? null
  return title ? `Chat · ${title}` : "Chat"
}

function ReleaseTopBar({ onMenu }: { onMenu?: () => void }) {
  const { navOpen, setNavOpen, view, setCmdOpen } = useStore()
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-card px-3">
      <Tooltip>
        <TooltipTrigger asChild>
          <button aria-label={onMenu ? "Open menu" : navOpen ? "Collapse sidebar" : "Expand sidebar"} onClick={() => (onMenu ? onMenu() : setNavOpen(!navOpen))} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <PanelLeftIcon className="size-[18px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent>Sidebar · ⌘B</TooltipContent>
      </Tooltip>
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <a className="hidden shrink-0 sm:block" href="/app" aria-label="RevenuesRocket.ai companies">
          <Image src="/brand-kit/files/icon-light.svg" alt="" width={28} height={28} unoptimized/>
        </a>
        <ProjectSwitcher fallbackName="Project" />
        <ChevronRightIcon className="hidden size-3.5 text-faint sm:block" />
        <span className="hidden truncate text-muted-foreground sm:inline">{VIEW_LABEL[view]}</span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <button onClick={() => setCmdOpen(true)} className="hidden h-8 w-[235px] items-center gap-2 rounded-lg border bg-card px-2.5 text-[13px] whitespace-nowrap text-faint hover:border-border-strong md:flex lg:w-[260px]">
          <SearchIcon className="size-4" />
          Search or jump to…
          <kbd className="ml-auto rounded border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground">⌘K</kbd>
        </button>
        <AccountMenu />
      </div>
    </header>
  )
}

function CrewActions() {
  const { agentState, comments: mockComments, setView, phase, setRightPanel, setCampaignTab } = useStore()
  const working = Object.values(agentState).filter((s) => s === "working").length
  const needs = useInbox().length
  const comments = useComments(mockComments)
  const newComments = comments.filter((c) => c.status === "new").length
  return (
    <>
      {phase === "running" && (
        <div className="hidden items-center gap-1.5 lg:flex">
          <button onClick={() => setCampaignTab("activity")} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-success-soft px-2.5 text-[13px] font-medium text-success">
            <span className={cn("size-1.5 rounded-full bg-current", working > 0 && "rr-pulse")} />
            {working} working
          </button>
          {needs > 0 && (
            <button onClick={() => setView("inbox")} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-warning-soft px-2.5 text-[13px] font-medium text-warning">
              <CheckSquareIcon className="size-3.5" />
              {needs} need you
            </button>
          )}
        </div>
      )}
      <button aria-label="Agent activity" onClick={() => setRightPanel("activity")} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent sm:hidden">
        <ActivityIcon className="size-[18px]" />
      </button>
      {IS_RELEASE && (
        <button aria-label="Notifications" onClick={() => setView("inbox")} className="relative grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent">
          <BellIcon className="size-[18px]" />
          {newComments > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-destructive" />}
        </button>
      )}
    </>
  )
}

/** Account is a hash route built by the auth package (ACCOUNT_HREF). */
function openAccount() {
  window.location.hash = ACCOUNT_HREF
}

function ProjectCommands({ admin, onOpenChange }: { admin:boolean; onOpenChange: (open: boolean) => void }) {
  const assistant=useAssistant()
  const { setView, setAgentSheet, skipToRunning, resetDemo } = useStore()
  const run = (fn: () => void) => () => {
    onOpenChange(false)
    fn()
  }
  return (
    <>
      <CommandGroup heading="Go to">
        {!IS_RELEASE && <CommandItem onSelect={run(() => assistant ? assistant.open() : setView("home"))}><PlusIcon /> New chat <CommandShortcut>⇧⌘O</CommandShortcut></CommandItem>}
        {NAV.filter((n) => n.id !== "company-assets" && (admin||!["agents","workflows","connections","widget"].includes(n.id)) && isViewVisible(n.id)).map((n) => {
          const label =
            n.id === "campaign" && !IS_MOCK
              ? "Campaign"
              : n.id === "inbox"
                ? "Approvals & Tasks"
                : n.id === "knowledge" && !IS_RELEASE
                  ? "Project Brain"
                  : n.label
          const Icon = n.id === "inbox" ? ListChecks : n.icon
          return (
            <CommandItem key={n.id} keywords={n.id.endsWith("assets") ? ["library", "media", "files", "logos", "images"] : []} onSelect={run(() => setView(n.id))}><Icon /> {label}</CommandItem>
          )
        })}
        {admin&&<CommandItem onSelect={run(() => setView("project-settings"))}><SettingsIcon /> Project settings</CommandItem>}
        <CommandItem onSelect={run(openAccount)}><UserRoundIcon /> Account</CommandItem>
      </CommandGroup>
      {!IS_RELEASE && (
        <>
          <CommandGroup heading="Message an agent">
            {AGENTS.map((a) => (
              <CommandItem key={a.id} onSelect={run(() => setAgentSheet(a.id))}><BotIcon /> {a.name} · {a.role}</CommandItem>
            ))}
          </CommandGroup>
          {IS_MOCK && (
            <CommandGroup heading="Demo">
              <CommandItem onSelect={run(skipToRunning)}><PlayIcon /> Jump to a running campaign</CommandItem>
              <CommandItem onSelect={run(resetDemo)}><RotateCcwIcon /> Reset demo</CommandItem>
            </CommandGroup>
          )}
        </>
      )}
    </>
  )
}

function ReleaseCommandMenu() {
  const { cmdOpen, setCmdOpen, setView } = useStore()
  const { role } = useWebsiteAgent()
  const canCreate = role === undefined || canEditContent(role)
  const run = (fn: () => void) => () => { setCmdOpen(false); fn() }
  return (
    <CommandDialog open={cmdOpen} onOpenChange={setCmdOpen} title="Search" description="Jump to a page or an agent">
      <CommandInput placeholder="Search pages and actions…" />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        <CommandGroup heading="Go to">
          <CommandItem onSelect={run(() => navigateWebsite("agents"))}><MessageCircleIcon /> Website assistants</CommandItem>
          {canCreate && <CommandItem onSelect={run(() => navigateWebsite("create"))}><PlusIcon /> New assistant</CommandItem>}
          {NAV.filter((n) => isViewVisible(n.id)).map((n) => (
            <CommandItem key={n.id} keywords={n.id.endsWith("assets") ? ["library", "media", "files", "logos", "images"] : []} onSelect={run(() => setView(n.id))}><n.icon /> {n.id === "campaign" && !IS_MOCK ? "Campaign" : n.label}</CommandItem>
          ))}
          <CommandItem onSelect={run(() => setView("project-settings"))}><SettingsIcon /> Project settings</CommandItem>
          <CommandItem onSelect={run(openAccount)}><UserRoundIcon /> Account</CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}

const RAIL: { id: Exclude<RightPanel, null>; label: string; icon: React.ElementType }[] = [
  { id: "activity", label: "Agent activity", icon: ActivityIcon },
  { id: "tasks", label: "Tasks", icon: ListTodoIcon },
  { id: "budget", label: "Budget and cost", icon: WalletIcon },
  { id: "log", label: "Event log", icon: ScrollTextIcon },
]

function RightRail() {
  const { rightPanel, setRightPanel, agentState } = useStore()
  const working = Object.values(agentState).some((s) => s === "working")
  return (
    <aside aria-label="Tools" className="hidden w-12 shrink-0 flex-col items-center gap-1 border-l bg-card py-3 sm:flex">
      {RAIL.map((r) => (
        <Tooltip key={r.id}>
          <TooltipTrigger asChild>
            <button
              aria-label={r.label}
              aria-pressed={rightPanel === r.id}
              onClick={() => setRightPanel(rightPanel === r.id ? null : r.id)}
              className={cn("relative grid size-9 place-items-center rounded-lg", rightPanel === r.id ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
            >
              <r.icon className="size-[18px]" />
              {r.id === "activity" && working && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-success rr-pulse text-success" />}
            </button>
          </TooltipTrigger>
          <TooltipContent side="left">{r.label} {r.id === "activity" && "· ⌘."}</TooltipContent>
        </Tooltip>
      ))}
    </aside>
  )
}
