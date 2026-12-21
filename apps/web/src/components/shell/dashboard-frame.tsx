"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import {
  ArrowLeftIcon,
  BellIcon,
  Building2,
  CheckIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  LogOutIcon,
  PanelLeftIcon,
  PlugIcon,
  PlusIcon,
  RocketIcon,
  SearchIcon,
  SettingsIcon,
  UserRoundIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { cn } from "../../lib/utils"
import { signOut, useSession } from "@/lib/auth"
import { IS_MOCK } from "@/lib/data/client"
import { useWindowWidth } from "@/lib/use-size"
import { AccountAvatar } from "@/components/auth/account-avatar"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { MyConnectorsTab } from "../connectors/my-connectors-tab"
import { IkigaiDock } from "./ikigai-dock"
import { NotificationBell } from "../notifications/notification-bell"
import { NotificationRulesTab } from "../notifications/notification-rules-tab"
import { CompanyMark } from "./company-mark"
import { useCompanyBrandMarks } from "../../lib/company-brand-mark"
import { navigateWorkspaceClient } from "../loading-overlay"
import { findProject } from "./dashboard-nav"
import {
  ResizableSidebar,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_WIDTH_STORAGE_KEY,
  clampSidebarWidth,
} from "./resizable-sidebar"

const AccountView = dynamic(() => import("../views/account/account").then((m) => m.AccountView))

export type AccountModalTab = "profile" | "connectors" | "notifications"

export type DashboardFrameProps = {
  org: Company
  orgs: Company[]
  projectId?: string
  hasAssets?: boolean
  subtitle?: React.ReactNode
  assistantDock?: (collapse:()=>void,open:boolean)=>React.ReactNode
  actions?: React.ReactNode
  nav: (opts: { collapsed: boolean; onNavigate?: () => void }) => React.ReactNode
  commandOpen?: boolean
  onCommandOpenChange?: (open: boolean) => void
  commandMenu?: (opts: { open: boolean; onOpenChange: (open: boolean) => void }) => React.ReactNode
  onProjectSettings?: () => void
  onNavigateCompany?: (href: string) => void
  children: React.ReactNode
}

/** Shared outer shell for the Full company and project dashboards. */
export function DashboardFrame({
  org,
  orgs,
  projectId,
  subtitle,
  actions,
  assistantDock,
  nav,
  commandOpen,
  onCommandOpenChange,
  commandMenu,
  onProjectSettings,
  onNavigateCompany,
  children,
}: DashboardFrameProps) {
  const w = useWindowWidth()
  const isMobile = w < 768
  const isTablet = w >= 768 && w < 1024
  const drawerMode = w < 1024
  const showSidebar = w >= 1024

  const [drawerOpen, setDrawerOpen] = React.useState(false)
  const [innerNavOpen, setInnerNavOpen] = React.useState(true)
  const [sideWidth, setSideWidthState] = React.useState(SIDEBAR_DEFAULT_WIDTH)
  const [innerCmdOpen, setInnerCmdOpen] = React.useState(false)
  const [accountOpen, setAccountOpen] = React.useState(false)
  const [accountTab, setAccountTab] = React.useState<AccountModalTab>("profile")

  const openAccountTab = React.useCallback((tab: AccountModalTab) => {
    setAccountTab(tab)
    setAccountOpen(true)
  }, [])

  const activeProject = findProject(org, projectId)
  const resolveSignalHref = React.useCallback(
    (rawHref: string): string => {
      const base = activeProject ? `/${org.slug}/${activeProject.slug}` : `/${org.slug}`
      if (rawHref.startsWith("/administration/connectors")) return `${base}?section=connectors`
      if (rawHref.startsWith("/runs")) return `${base}?section=runs`
      if (rawHref.startsWith("/approvals")) return activeProject ? `${base}?section=tasks` : `${base}?tasks=mine`
      if (rawHref.startsWith("/brain")) return activeProject ? `${base}?section=tasks` : `${base}?tasks=mine`
      return rawHref
    },
    [org.slug, activeProject],
  )

  const menuRef = React.useRef<HTMLButtonElement>(null)
  const priorFocusRef = React.useRef<HTMLElement | null>(null)
  const cmdOpen = commandOpen ?? innerCmdOpen
  const setCmdOpen = onCommandOpenChange ?? setInnerCmdOpen

  // Hydrate persisted sidebar preferences cleanly after mount to prevent SSR mismatch.
  React.useEffect(() => {
    let live = true
    queueMicrotask(() => {
      if (!live) return
      try {
        const savedNav = window.localStorage.getItem("rr-nav")
        if (savedNav === "1" || savedNav === "0") {
          setInnerNavOpen(savedNav === "1")
        } else {
          setInnerNavOpen(window.innerWidth >= 1280)
        }
        const savedWidth = Number(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY))
        if (Number.isFinite(savedWidth) && savedWidth > 0) {
          setSideWidthState(clampSidebarWidth(savedWidth))
        }
      } catch {
        /* private mode */
      }
    })
    return () => {
      live = false
    }
  }, [])

  const openCommand = React.useCallback(() => {
    if (cmdOpen) return
    const active = document.activeElement
    priorFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null
    setCmdOpen(true)
  }, [cmdOpen, setCmdOpen])

  const setNav = React.useCallback((next: boolean) => {
    setInnerNavOpen(next)
    try {
      window.localStorage.setItem("rr-nav", next ? "1" : "0")
    } catch {
      /* private mode */
    }
  }, [])

  const setSideWidth = React.useCallback((nextWidth: number) => {
    const clamped = clampSidebarWidth(nextWidth)
    setSideWidthState(clamped)
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(clamped))
    } catch {
      /* private mode */
    }
  }, [])

  const restoreFocus = React.useCallback(() => {
    window.setTimeout(() => menuRef.current?.focus(), 0)
  }, [])

  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === "k") {
        e.preventDefault()
        openCommand()
      } else if (mod && k === "b") {
        e.preventDefault()
        if (drawerMode) setDrawerOpen((open) => !open)
        else setNav(!innerNavOpen)
      }
    }
    window.addEventListener("keydown", on)
    return () => window.removeEventListener("keydown", on)
  }, [drawerMode, innerNavOpen, openCommand, setNav])

  const wasCmdOpen = React.useRef(cmdOpen)
  React.useEffect(() => {
    const wasOpen = wasCmdOpen.current
    wasCmdOpen.current = cmdOpen
    if (!wasOpen || cmdOpen) return
    const target = priorFocusRef.current
    priorFocusRef.current = null
    const id = window.setTimeout(() => {
      if (target && target.isConnected && target.getClientRects().length > 0) target.focus()
      else menuRef.current?.focus()
    }, 220)
    return () => window.clearTimeout(id)
  }, [cmdOpen])

  const openMenu = () => {
    if (drawerMode) setDrawerOpen(true)
    else setNav(!innerNavOpen)
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh flex-col overflow-hidden bg-background">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-card px-2.5 sm:gap-3 sm:px-4">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                ref={menuRef}
                type="button"
                aria-label={drawerMode ? "Open menu" : innerNavOpen ? "Collapse sidebar" : "Expand sidebar"}
                onClick={openMenu}
                className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              >
                <PanelLeftIcon className="size-[18px]" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{drawerMode ? "Menu" : "Sidebar · ⌘B"}</TooltipContent>
          </Tooltip>

          {/* Left breadcrumb cluster: flex-1 min-w-0 prevents crowding right utilities */}
          <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-1.5">
            <CompanySwitcher org={org} orgs={orgs} />
            <ChevronRightIcon className="size-3.5 shrink-0 text-faint" aria-hidden="true" />
            <FullProjectSwitcher org={org} projectId={projectId} />
            {subtitle && (
              <>
                <ChevronRightIcon
                  className="hidden size-3.5 shrink-0 text-faint lg:block"
                  aria-hidden="true"
                />
                <span className="hidden min-w-0 truncate text-[13.5px] text-muted-foreground lg:inline">
                  {subtitle}
                </span>
              </>
            )}
          </div>

          {/* Right utility cluster */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              aria-label="Search"
              onClick={openCommand}
              className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"
            >
              <SearchIcon size={17} />
            </button>
            <button
              type="button"
              onClick={openCommand}
              className="hidden h-8 w-[210px] items-center gap-2 rounded-lg border bg-card px-2.5 text-[13px] whitespace-nowrap text-faint hover:border-border-strong md:flex lg:w-[250px]"
            >
              <SearchIcon className="size-4 shrink-0" />
              <span className="truncate">Search or jump to…</span>
              <kbd className="ml-auto rounded border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground">
                ⌘K
              </kbd>
            </button>
            {actions}
            <NotificationBell
              orgSlug={org.slug}
              onOpenSettings={() => openAccountTab("notifications")}
              onNavigate={(href) => {
                if (href.startsWith("/account/connectors")) {
                  openAccountTab("connectors")
                  return
                }
                const target = resolveSignalHref(href)
                onNavigateCompany?.(target)
              }}
            />
            <AccountDropdown
              orgSlug={org.slug}
              showProjectSettings={!!onProjectSettings}
              onProjectSettings={onProjectSettings}
              accountOpen={accountOpen}
              onAccountOpenChange={setAccountOpen}
              accountTab={accountTab}
              onAccountTabChange={setAccountTab}
            />
          </div>
        </header>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {isTablet && (
            <aside
              data-testid="tablet-rail"
              className="h-full w-[60px] shrink-0 overflow-hidden border-r bg-card"
            >
              {nav({ collapsed: true })}
            </aside>
          )}
          {showSidebar && (
            <ResizableSidebar
              collapsed={!innerNavOpen}
              width={sideWidth}
              onWidthChange={setSideWidth}
              onCollapsedChange={(nextCollapsed) => setNav(!nextCollapsed)}
              expandedContent={nav({ collapsed: false })}
              railContent={nav({ collapsed: true })}
            />
          )}
          {children}
          {assistantDock && (
            <IkigaiDock
              desktop={!drawerMode}
              panel={assistantDock}
              onOpen={() => {
                if (drawerMode) setDrawerOpen(false)
                else setNav(false)
              }}
            />
          )}
        </div>

        <Sheet
          open={drawerOpen}
          onOpenChange={(open) => {
            setDrawerOpen(open)
            if (!open) restoreFocus()
          }}
        >
          <SheetContent
            side="left"
            className={isMobile ? "w-[min(85vw,300px)] p-0 sm:max-w-[300px]" : "w-[268px] p-0 sm:max-w-[268px]"}
            showCloseButton={false}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              menuRef.current?.focus()
            }}
          >
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <div className="h-full overflow-hidden">
              {nav({ collapsed: false, onNavigate: () => setDrawerOpen(false) })}
            </div>
          </SheetContent>
        </Sheet>

        {commandMenu?.({ open: cmdOpen, onOpenChange: setCmdOpen })}
      </div>
    </TooltipProvider>
  )
}

function handleWorkspaceNavClick(href: string) {
  return (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    navigateWorkspaceClient(href)
  }
}

function CompanySwitcher({ org, orgs }: { org: Company; orgs: Company[] }) {
  const companies = orgs.some((company) => company.id === org.id) ? orgs : [org, ...orgs]
  const brandMarks = useCompanyBrandMarks(companies)
  const activeMark = brandMarks[org.id]
  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <a
        href={"/" + org.slug}
        onClick={handleWorkspaceNavClick("/" + org.slug)}
        title={org.name}
        className="flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        <CompanyMark
          name={org.name}
          logoUrl={activeMark?.logoUrl ?? org.logoUrl}
          color={activeMark?.color ?? org.color}
          size="sm"
        />
        <span className="max-w-[30vw] truncate sm:max-w-[160px]">{org.name}</span>
      </a>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid="company-switcher"
            aria-label={`${org.name} — switch company`}
            className="grid size-7 shrink-0 place-items-center rounded-md text-faint hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
          >
            <ChevronsUpDownIcon className="size-3.5 shrink-0" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel className="text-[11.5px] font-medium text-faint">Companies</DropdownMenuLabel>
          {companies.map((company) => {
            const mark = brandMarks[company.id]
            return (
              <DropdownMenuItem key={company.id} asChild className="gap-2">
                <a
                  href={"/" + company.slug}
                  onClick={handleWorkspaceNavClick("/" + company.slug)}
                  aria-current={company.id === org.id ? "page" : undefined}
                >
                  <CompanyMark
                    name={company.name}
                    logoUrl={mark?.logoUrl ?? company.logoUrl}
                    color={mark?.color ?? company.color}
                    size="xs"
                  />
                  <span className="min-w-0 flex-1 truncate">{company.name}</span>
                  {company.id === org.id && <CheckIcon className="size-4 text-primary" aria-hidden="true" />}
                </a>
              </DropdownMenuItem>
            )
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="gap-2">
            <a href="/app?companies=1" onClick={handleWorkspaceNavClick("/app?companies=1")}>
              <Building2 className="size-4 text-muted-foreground" aria-hidden="true" />
              All companies
            </a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** The one project switcher in Full: reads only org.projects and the validated project id. */
function FullProjectSwitcher({ org, projectId }: { org: Company; projectId?: string }) {
  const project = findProject(org, projectId)
  const label = project?.name ?? "Select project"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="project-switcher"
          aria-label={project ? `${project.name} — switch project` : "Select project"}
          className="flex h-7 min-w-0 items-center gap-1.5 rounded-lg px-2 text-sm text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        >
          <RocketIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="max-w-[34vw] truncate font-medium sm:max-w-[180px]">{label}</span>
          <ChevronsUpDownIcon className="size-3.5 shrink-0 text-faint" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-[11.5px] font-medium text-faint">Projects</DropdownMenuLabel>
        {org.projects.length === 0 ? (
          <div className="px-2 py-1.5 text-[12.5px] text-faint">No projects yet</div>
        ) : (
          org.projects.map((item) => (
            <DropdownMenuItem key={item.id} asChild className="gap-2">
              <a
                href={"/" + org.slug + "/" + item.slug}
                onClick={handleWorkspaceNavClick("/" + org.slug + "/" + item.slug)}
                aria-current={project?.id === item.id ? "page" : undefined}
              >
                <RocketIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {project?.id === item.id && <CheckIcon className="size-4 text-primary" aria-hidden="true" />}
              </a>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="gap-2">
          <a
            href={"/" + org.slug}
            onClick={handleWorkspaceNavClick("/" + org.slug)}
            title={org.name}
          >
            <ArrowLeftIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            Back to company
          </a>
        </DropdownMenuItem>
        {org.canCreate && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="gap-2">
              <a
                href={"/" + org.slug + "?new=1"}
                onClick={handleWorkspaceNavClick("/" + org.slug + "?new=1")}
                data-testid="new-project"
              >
                <PlusIcon className="size-4" aria-hidden="true" />
                New project
              </a>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AccountDropdown({
  orgSlug = "workspace",
  showProjectSettings,
  onProjectSettings,
  accountOpen,
  onAccountOpenChange,
  accountTab,
  onAccountTabChange,
}: {
  orgSlug?: string
  showProjectSettings?: boolean
  onProjectSettings?: () => void
  accountOpen?: boolean
  onAccountOpenChange?: (open: boolean) => void
  accountTab?: AccountModalTab
  onAccountTabChange?: (tab: AccountModalTab) => void
}) {
  const session = useSession()
  const [localOpen, setLocalOpen] = React.useState(false)
  const [localTab, setLocalTab] = React.useState<AccountModalTab>("profile")
  const [signingOut, setSigningOut] = React.useState(false)
  const email = IS_MOCK ? "demo@workoptional.ai" : session.email

  const open = accountOpen ?? localOpen
  const setOpen = onAccountOpenChange ?? setLocalOpen
  const activeTab = accountTab ?? localTab
  const setActiveTab = onAccountTabChange ?? setLocalTab

  const openToTab = (tab: AccountModalTab) => {
    setActiveTab(tab)
    setOpen(true)
  }

  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await signOut()
    } catch {
      // Leave the app even if the network sign-out call fails.
    } finally {
      if (!IS_MOCK) window.location.replace("/sign-in")
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          data-testid="my-account-modal"
          className="flex h-[88dvh] max-h-[820px] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
          aria-describedby={undefined}
        >
          {/* Fixed Modal Header + 3-Tab Underline Bar */}
          <div
            data-testid="my-account-modal-header"
            className="shrink-0 border-b border-border bg-card px-6 pt-5 pb-0"
          >
            <DialogTitle className="text-[17px] font-semibold tracking-tight text-foreground">
              My account
            </DialogTitle>
            <div
              role="tablist"
              aria-label="Account sections"
              className="mt-3 flex items-center gap-6 overflow-x-auto"
            >
              {(
                [
                  { id: "profile", label: "Profile & Security" },
                  { id: "connectors", label: "My Connectors" },
                  { id: "notifications", label: "Notifications" },
                ] as const
              ).map((item) => {
                const active = activeTab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`account-tab-${item.id}`}
                    onClick={() => setActiveTab(item.id)}
                    className={cn(
                      "relative shrink-0 cursor-pointer rounded-t-md px-0.5 pt-1 pb-3 text-[13px] font-medium outline-none focus:outline-none focus-visible:bg-muted/60 focus-visible:text-foreground",
                      active
                        ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Independently Scrollable Body */}
          <div
            data-testid="my-account-modal-body"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/20 px-6 py-5"
          >
            {activeTab === "profile" && <AccountView embedded />}
            {activeTab === "connectors" && <MyConnectorsTab orgSlug={orgSlug} />}
            {activeTab === "notifications" && (
              <NotificationRulesTab
                orgSlug={orgSlug}
                onOpenMyConnectors={() => setActiveTab("connectors")}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Your account"
            data-testid="account-menu"
            className="grid size-8 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <AccountAvatar />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="font-normal">
            <span className="block text-[11.5px] text-faint">Signed in as</span>
            <span className="block truncate text-[13px] font-medium" title={email}>
              {email || "…"}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            data-testid="account-link"
            onSelect={() => openToTab("profile")}
            className="min-h-10 gap-2"
          >
            <UserRoundIcon className="size-4" aria-hidden="true" /> My profile
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="account-connectors-link"
            onSelect={() => openToTab("connectors")}
            className="min-h-10 gap-2"
          >
            <PlugIcon className="size-4" aria-hidden="true" /> My connectors
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="account-notifications-link"
            onSelect={() => openToTab("notifications")}
            className="min-h-10 gap-2"
          >
            <BellIcon className="size-4" aria-hidden="true" /> Notifications
          </DropdownMenuItem>
          {showProjectSettings && (
            <DropdownMenuItem onSelect={() => onProjectSettings?.()} className="min-h-10 gap-2">
              <SettingsIcon className="size-4" aria-hidden="true" /> Project settings
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => void handleSignOut()}
            disabled={signingOut}
            className="min-h-10 gap-2"
            data-testid="sign-out"
          >
            <LogOutIcon className="size-4" aria-hidden="true" />
            {signingOut ? "Signing out…" : "Sign out"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
