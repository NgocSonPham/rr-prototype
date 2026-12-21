"use client"

// Full uses project actions below the private assistant. Release keeps its own directory.
import * as React from "react"
import {
  BrainIcon,
  ContactRound,
  Headset,
  ClipboardListIcon,
  ImagesIcon,
  LogOutIcon,
  Megaphone,
  MessageCircleIcon,
  MessagesSquareIcon,
  PaletteIcon,
  PlugIcon,
  PlusIcon,
  SettingsIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react"
import { useStore, type View } from "@/lib/store"
import { AccountAvatar } from "@/components/auth/account-avatar"
import { cn } from "@/lib/utils"
import { AgentAvatar } from "@/components/agent-avatar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { IS_MOCK } from "@/lib/data"
import { rememberWebsiteAgent, useWebsiteAgent, waitForWebsiteAgent } from "@/lib/data/website-agents"
import { canEditContent } from "@/lib/project-settings"
import { useSession } from "@/lib/auth"
import { IS_RELEASE } from "@/lib/release"
import { useSignOut } from "./account-menu"
import {
  isAgentRoute,
  navigateWebsite,
  useWebsiteRoute,
  websiteHash,
  type WebsiteRoute,
} from "@/components/views/website-agents/routes"
import { useUnreadConversations } from "@/components/views/conversations/use-project"
import { Item, RailButton, SectionHead } from "./dashboard-nav"

const PROJECT_RESOURCES = [
  { id: "assets", label: "Project Assets", icon: ImagesIcon },
  { id: "brand", label: "Brand Kit", icon: PaletteIcon },
  { id: "knowledge", label: "Project Brain", icon: BrainIcon },
] as const

/** Project settings items (Agents & Workflows live at Company level to avoid duplication). */
export const SETUP_NAV: { id: View; label: string; icon: React.ElementType; soon?: boolean }[] = [
  { id: "connections", label: "Connections", icon: PlugIcon },
  { id: "widget", label: "Website chat", icon: MessageCircleIcon },
  { id: "project-settings", label: "Project settings", icon: SettingsIcon },
]

const FOLD_KEY = "rr.navFold"

type Section = "library" | "setup" | "websites"

function useFold(): [Record<Section, boolean>, (s: Section) => void] {
  const [fold, setFold] = React.useState<Record<Section, boolean>>({ library: false, setup: true, websites: false })
  React.useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(FOLD_KEY) ?? "{}") as Partial<Record<Section, boolean>>
      // Read once after mount, so the server render and the first client render match.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFold((f) => ({ ...f, ...saved }))
    } catch {
      // private mode or bad JSON: everything open
    }
  }, [])
  const toggle = (s: Section) =>
    setFold((f) => {
      const next = { ...f, [s]: !f[s] }
      try {
        window.localStorage.setItem(FOLD_KEY, JSON.stringify(next))
      } catch {
        // private mode: holds for this page
      }
      return next
    })
  return [fold, toggle]
}

type NavProps = {
  admin?: boolean
  forceOpen?: boolean
  forceCollapsed?: boolean
  onNavigate?: () => void
  collapsed?: boolean
  /** True when a company/shared overlay section (?section=...) is open inside a Project route. */
  overlayActive?: boolean
  /** Clears any active ?section=... overlay before showing the clicked Project view. */
  onSelectProjectItem?: () => void
}

/** The Website assistants list: which assistant is open, and opening another one. */
function useWebsiteNav(view: View, onNavigate?: () => void) {
  const site = useWebsiteAgent()
  const websiteRoute = useWebsiteRoute()
  const goWebsite = (route: WebsiteRoute) => {
    navigateWebsite(route)
    onNavigate?.()
  }
  const wRoute = view === "website-agents" ? websiteRoute : null
  const inAgent = wRoute !== null && isAgentRoute(wRoute)
  const inCreate = wRoute !== null && ["create", "duplicate", "import"].includes(wRoute)
  // The assistant the portal shows now; only its row is current.
  const currentAgentId = site.live?.scope.agentId ?? (IS_MOCK ? site.agent.id : undefined)
  const [openingAgent, setOpeningAgent] = React.useState<string | null>(null)
  const openAgent = async (event: React.MouseEvent, agentId: string) => {
    const workspaceId = (site.demo ?? site.live)?.scope.workspaceId
    // The current assistant just follows the link.
    if (agentId === currentAgentId || !workspaceId) return
    event.preventDefault()
    if (openingAgent) return
    setOpeningAgent(agentId)
    try {
      await rememberWebsiteAgent(workspaceId, agentId)
      if (await waitForWebsiteAgent(workspaceId, agentId)) goWebsite("home")
    } finally {
      setOpeningAgent(null)
    }
  }
  // A viewer cannot create assistants; the link stays until the role is known.
  const canCreate = site.role === undefined || canEditContent(site.role)
  return { site, goWebsite, inAgent, inCreate, currentAgentId, openingAgent, openAgent, canCreate }
}

function WebsiteAgentsList({ nav, onNavigate }: { nav: ReturnType<typeof useWebsiteNav>; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col gap-px" data-testid="nav-website-agents">
      {nav.site.loading && <li aria-hidden className="h-[29.5px]" />}
      {nav.site.agents.map((a) => (
        <li key={a.id}>
          <NestedItem
            indent={34}
            active={nav.inAgent && a.id === nav.currentAgentId}
            route="home"
            onClick={(event) => {
              void nav.openAgent(event, a.id)
              if (a.id === nav.currentAgentId) onNavigate?.()
            }}
            busy={nav.openingAgent === a.id}
            title={a.live ? `${a.name} · live ${a.version}` : `${a.name} · not live yet`}
          >
            {/* The assistant's face, with a dot for live (green) or not live yet (grey). */}
            <span className="relative shrink-0">
              <AgentAvatar id={a.id} name={a.name} avatarUrl={a.avatarUrl} accent={a.accent} size="xs" />
              <span
                aria-hidden
                className={cn(
                  "absolute -right-0.5 -bottom-0.5 size-[7px] rounded-full ring-[1.5px] ring-card",
                  a.live ? "bg-success" : "bg-[#c7ccd4]",
                )}
              />
            </span>
            <span className="min-w-0 truncate">{a.name}</span>
          </NestedItem>
        </li>
      ))}
      {nav.canCreate && (
        <li>
          <NestedItem indent={36} primary active={nav.inCreate} route="create" onClick={onNavigate}>
            <PlusIcon className="size-3.5 shrink-0" aria-hidden />
            New assistant
          </NestedItem>
        </li>
      )}
    </ul>
  )
}

/** Both scopes share the assistant directory, rows, rail and drawer.
 * Keep crew subscriptions in full-only children, even when a hidden URL is opened. */
export function LeftNav({
  admin,
  forceOpen,
  forceCollapsed,
  onNavigate,
  collapsed,
  overlayActive = false,
  onSelectProjectItem,
}: NavProps) {
  const { view, setView, navOpen } = useStore()
  const open = collapsed !== undefined ? !collapsed : !forceCollapsed && (forceOpen || navOpen)
  const websites = useWebsiteNav(view, onNavigate)
  const unread = useUnreadConversations()
  const [fold, toggle] = useFold()
  const go = (v: View) => {
    onSelectProjectItem?.()
    setView(v)
    onNavigate?.()
  }
  const directory = view === "website-agents" && !websites.inAgent && !websites.inCreate

  if (IS_RELEASE) {
    if (!open) {
      return (
        <nav
          aria-label="Main navigation"
          className="flex h-full w-[60px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r bg-card px-2 py-3"
        >
          <RailButton
            label={unread ? `Conversations, ${unread} new` : "Conversations"}
            icon={MessagesSquareIcon}
            active={view === "conversations"}
            onClick={() => go("conversations")}
            dot={unread > 0}
          />
          <RailButton label="Leads" icon={UsersIcon} active={view === "leads"} onClick={() => go("leads")} />
          <div className="my-2 h-px w-8 bg-border" />
          <RailButton
            label="Website assistants"
            icon={MessageCircleIcon}
            active={view === "website-agents" && !websites.inCreate}
            onClick={() => websites.goWebsite("agents")}
          />
          {websites.canCreate && (
            <RailButton
              label="New assistant"
              icon={PlusIcon}
              active={websites.inCreate}
              onClick={() => websites.goWebsite("create")}
            />
          )}
          <div className="my-2 h-px w-8 bg-border" />
          <RailButton
            label="Project settings"
            icon={SettingsIcon}
            active={view === "project-settings"}
            onClick={() => go("project-settings")}
          />
          <div className="flex-1" />
          <RailButton label="Account" icon={UserRoundIcon} active={view === "account"} onClick={() => go("account")} />
          {!IS_MOCK && <SignOutRail />}
        </nav>
      )
    }
    return (
      <nav
        aria-label="Main navigation"
        className="flex h-full w-[248px] shrink-0 flex-col border-r bg-card"
        data-release="website-agents"
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin]">
          <div className="mt-3 flex flex-col gap-0.5">
            <Item
              icon={MessagesSquareIcon}
              label="Conversations"
              active={view === "conversations"}
              onClick={() => go("conversations")}
              badge={unread}
            />
            <Item icon={UsersIcon} label="Leads" active={view === "leads"} onClick={() => go("leads")} />
          </div>
          <SectionHead
            label="Website assistants"
            icon={MessageCircleIcon}
            folded={fold.websites}
            onFold={() => toggle("websites")}
            onOpen={() => websites.goWebsite("agents")}
            current={directory}
            active={view === "website-agents"}
          />
          {!fold.websites && <WebsiteAgentsList nav={websites} onNavigate={onNavigate} />}
          <div className="mt-4 flex flex-col gap-0.5 border-t pt-3">
            <Item
              icon={SettingsIcon}
              label="Project settings"
              active={view === "project-settings"}
              onClick={() => go("project-settings")}
            />
            <Item icon={UserRoundIcon} label="Account" active={view === "account"} onClick={() => go("account")} />
          </div>
        </div>
        <ReleaseFooter />
      </nav>
    )
  }

  if (!open) {
    return (
      <>
        <RailButton
          label="Overview"
          icon={ClipboardListIcon}
          active={!overlayActive && view === "overview"}
          onClick={() => go("overview")}
          testId="rail-project-overview"
        />
        <RailButton
          label="Campaigns"
          icon={Megaphone}
          active={!overlayActive && (view === "campaigns" || view === "campaign")}
          onClick={() => go("campaigns")}
          testId="rail-project-campaigns"
        />
        <RailButton
          label="Customer conversations"
          icon={Headset}
          active={!overlayActive && view === "conversations"}
          onClick={() => go("conversations")}
          badge={unread}
          badgeTone="danger"
          dot={unread > 0}
          testId="rail-project-conversations"
        />
        <RailButton
          label="Leads"
          icon={ContactRound}
          active={!overlayActive && view === "leads"}
          onClick={() => go("leads")}
          testId="rail-project-leads"
        />
        {PROJECT_RESOURCES.map((n) => (
          <RailButton
            key={n.id}
            label={n.label}
            icon={n.icon}
            active={!overlayActive && (view === n.id || (n.id === "assets" && view === "attached-assets"))}
            onClick={() => go(n.id)}
            testId={`rail-project-${n.id}`}
          />
        ))}
        {admin && (
          <>
            <div className="my-1 h-px w-6 shrink-0 bg-border/80" />
            {SETUP_NAV.map((n) => (
              <RailButton
                key={n.id}
                label={n.label}
                icon={n.icon}
                active={!overlayActive && view === n.id}
                onClick={() => go(n.id)}
                testId={`rail-project-${n.id}`}
              />
            ))}
          </>
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-0.5">
      <Item
        icon={ClipboardListIcon}
        label="Overview"
        active={!overlayActive && view === "overview"}
        onClick={() => go("overview")}
        testId="nav-project-overview"
      />
      <Item
        icon={Megaphone}
        label="Campaigns"
        active={!overlayActive && (view === "campaigns" || view === "campaign")}
        onClick={() => go("campaigns")}
        testId="nav-project-campaigns"
      />
      <Item
        icon={Headset}
        label="Customer conversations"
        active={!overlayActive && view === "conversations"}
        onClick={() => go("conversations")}
        badge={unread}
        badgeTone="danger"
        testId="nav-project-conversations"
      />
      <Item
        icon={ContactRound}
        label="Leads"
        active={!overlayActive && view === "leads"}
        onClick={() => go("leads")}
        testId="nav-project-leads"
      />
      {PROJECT_RESOURCES.map((n) => (
        <Item
          key={n.id}
          icon={n.icon}
          label={n.label}
          active={!overlayActive && (view === n.id || (n.id === "assets" && view === "attached-assets"))}
          onClick={() => go(n.id)}
          testId={`nav-project-${n.id}`}
        />
      ))}
      {admin && (
        <>
          <div className="my-1 border-t border-border/60" />
          {SETUP_NAV.map((n) => (
            <Item
              key={n.id}
              icon={n.icon}
              label={n.label}
              active={!overlayActive && view === n.id}
              onClick={() => go(n.id)}
              testId={`nav-project-${n.id}`}
            />
          ))}
        </>
      )}
    </div>
  )
}

function SignOutRail() {
  const out = useSignOut()
  return <RailButton label="Sign out" icon={LogOutIcon} active={false} onClick={() => void out.signOut()} />
}

function ReleaseFooter() {
  const session = useSession()
  const email = IS_MOCK ? "demo@workoptional.ai" : session.email
  const out = useSignOut()
  return (
    <div className="flex shrink-0 items-center gap-2.5 border-t px-4 py-3">
      <AccountAvatar />
      <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground" title={email}>
        {email}
      </span>
      {!IS_MOCK && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={() => void out.signOut()}
              disabled={out.busy}
              aria-label="Sign out"
              data-testid="nav-sign-out"
              className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <LogOutIcon className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">Sign out</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}

/** A Website agents sub-item: deeper indent, optional live dot and title. */
function NestedItem({
  indent,
  small,
  primary,
  active,
  busy,
  route,
  onClick,
  title,
  children,
}: {
  indent: number
  small?: boolean
  primary?: boolean
  active: boolean
  busy?: boolean
  route: WebsiteRoute
  onClick?: (event: React.MouseEvent) => void
  title?: string
  children: React.ReactNode
}) {
  return (
    <a
      href={websiteHash(route)}
      onClick={onClick}
      title={title}
      aria-current={active ? "page" : undefined}
      aria-busy={busy ? "true" : undefined}
      style={{ paddingLeft: indent, paddingRight: 10 }}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
        small ? "py-[5px] text-[13px]" : "py-1.5 text-[13.5px]",
        active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
        primary && "text-primary hover:text-primary",
      )}
    >
      {children}
    </a>
  )
}
