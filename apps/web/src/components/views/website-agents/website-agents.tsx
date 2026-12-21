"use client"

import { LoadingState } from "../../ui/loading-state"
import * as React from "react"
import { useSession } from "@/lib/auth"
import { IS_MOCK } from "@/lib/data/client"
import { MessageSquareIcon, PencilIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { refreshWebsiteAgent, rememberWebsiteAgent, renameWebsiteAgent, useWebsiteAgent, waitForWebsiteAgent, WEBSITE_AGENT, type VersionSelection, type WebsiteAgentData } from "@/lib/data/website-agents"
import { rememberWebsiteSite } from "@/lib/data/website-site"
import { bindConflictFor, clearBindConflict, raiseBindConflict, readBindConflict, subscribeBindConflict, type BindConflictCandidate, type BindConflictNotice } from "@/lib/website-agent/bind/notice"
import { AGENT_SCREENS, activeAgentTab, isAgentRoute, navigateWebsite, redirectWebsiteHash, useWebsiteHash, useWebsiteRoute, websiteHash, type WebsiteRoute, type WebsiteScreen } from "./routes"
import { LiveTryPanel, TRY_CHAT, TrySeparator, useViewportWidth, useWideTryPanel, type TryLocale } from "./try-panel"
import { TRY_PANEL, clampTryWidth, readTryWidth, useTrySession, writeTryWidth } from "./try-session"
import { HomeScreen } from "./home/home"
import { BehaviourScreen } from "./behaviour/behaviour"
import { KnowledgeScreen } from "./knowledge/knowledge"
import { TestScreen } from "./test/test-screen"
import { VersionsScreen, PublishDialog } from "./versions"
import { ReviewPublishDialog } from "./publish/review-publish-dialog"
import { CreateScreen } from "./create"
import { SyncScreen } from "./flows"
import { DraftImportScreen } from "./draft-import"
import { LessonsScreen } from "./lessons"
import { WebsitesScreen } from "./websites/websites"
import { WebsiteBindScreen } from "./websites/bind"
import { Btn, Card, Pill, Sub } from "./ui"
import { AgentHeader, AgentHeaderSkeleton, AgentTabs } from "./shell/agent-header"
import { publishSummary, statusSummary } from "./shell/agent-summary"
import { NARROW_ICON, TAB_BTN, TAB_SECONDARY, TabActionsSlot } from "./shell/tab-actions"
import { RailButton } from "./shell/workspace-layout"
import { canEditContent } from "@/lib/project-settings"
import { AgentAvatar } from "@/components/agent-avatar"
import { agentLook, type AgentLook } from "@/lib/agent-avatar"
import { inboxRedirect } from "../conversations/route"
import { AGENT_NAME_MAX, agentNameError, normalizeAgentName } from "@/lib/website-agent/agent-name"

export { parseWebsiteRoute, websiteHash } from "./routes"
export type { WebsiteRoute, WebsiteScreen } from "./routes"

/**
 * The Website agents section (#192, B37; redesign shell). One app view, several
 * screens; the screen after the colon in the hash (`#website-agents:knowledge`)
 * picks which one. Old names (`#website-agents:brain`) still open their tab.
 */
export function WebsiteAgentsView() {
  const data = useWebsiteAgent()
  const route = useWebsiteRoute()
  const hash = useWebsiteHash()
  const go = navigateWebsite
  const { id: userId } = useSession()
  // Resolve an old Inbox link once. Only signed agents have UUIDs. A sample
  // slug would invalidate the project route and drop the status filter.
  const inboxTarget = route === "inbox" ? inboxRedirect(hash, data.live?.scope.agentId) : null
  React.useEffect(() => {
    if (window.location.hash !== hash) return
    if (route === "inbox") {
      if (!data.loading && inboxTarget) window.location.replace(inboxTarget)
      return
    }
    const next = redirectWebsiteHash(hash)
    if (next) window.history.replaceState(window.history.state, "", next)
  }, [route, hash, data.loading, inboxTarget])
  // The losing-bind notice lives in a small external store, not in the binding
  // form. A normal store refresh can find the binding another submission won
  // and replace that form with the connected site; the notice stays above
  // either surface until the operator acts or leaves. Its scope keeps it off
  // another agent, project or signed person.
  const workspaceId = data.live?.scope.workspaceId
  const agentId = data.live?.scope.agentId
  const notice = React.useSyncExternalStore(
    subscribeBindConflict,
    () => bindConflictFor(readBindConflict(), { userId, workspaceId, agentId }),
    () => null,
  )
  React.useEffect(() => {
    if (route !== "website") {
      clearBindConflict()
      return
    }
    const raised = readBindConflict()
    // An unfinished session or scope is not a mismatch; keep the notice until
    // the signed person, project and agent are known.
    if (!raised || !userId || !workspaceId || !agentId) return
    if (!bindConflictFor(raised, { userId, workspaceId, agentId })) clearBindConflict()
  }, [route, userId, workspaceId, agentId])

  if (route === "agents") return <AgentDirectory data={data} go={go} />
  if (isAgentRoute(route) && data.loading && !data.live) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-background">
        <AgentHeaderSkeleton />
        <div className="p-6"><AgentStatus data={data} /></div>
      </div>
    )
  }
  if (isAgentRoute(route) && (data.loading || data.error || data.empty)) {
    return <div className="p-6"><AgentStatus data={data} /></div>
  }
  if (route === "inbox") {
    return inboxTarget ? null : (
      <p role="alert" className="p-6">This conversation link is invalid. <a className="underline" href="#conversations">Open Conversations</a></p>
    )
  }
  const raise = (candidate: BindConflictCandidate) => {
    if (!userId || !workspaceId || !agentId) return
    raiseBindConflict(candidate, { userId, workspaceId, agentId })
  }
  const website = route !== "website" ? null : (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {notice && (
        <div className="px-4 pt-4 md:px-6">
          <BindConflictNoticeCard
            notice={notice}
            onOpen={() => {
              if (notice.retainedSiteId) rememberWebsiteSite(notice.workspaceId, notice.agentId, notice.retainedSiteId)
              clearBindConflict()
              void refreshWebsiteAgent()
            }}
            onDismiss={() => clearBindConflict()}
          />
        </div>
      )}
      <div className="min-h-0 flex-1">
        <WebsitesScreen key={data.live?.site?.id} data={data} go={go} connection={data.live && !data.live.site
          ? canEditContent(data.role)
            ? <WebsiteBindScreen key={data.live.scope.agentId} data={data} go={go} conflict={notice} onConflict={raise} />
            : <p className="m-4 rounded-xl border border-dashed p-4 text-[13px] text-muted-foreground">This assistant is not on a website yet. An owner or editor can connect one.</p>
          : null} />
      </div>
    </div>
  )

  if (!AGENT_SCREENS.includes(route)) {
    return (
      <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-background">
        <div className={cn("mx-auto flex w-full max-w-[1120px] min-w-0 flex-col gap-4 px-6 py-5",
          route === "lessons" && "px-3 sm:px-4 lg:px-6")}>
          {route === "create" && <CreateScreen data={WEBSITE_AGENT} mode="template" go={go} />}
          {route === "duplicate" && <CreateScreen data={data} mode="duplicate" go={go} />}
          {route === "import" && <DraftImportScreen data={data} go={go} />}
          {route === "sync" && <SyncScreen data={data} go={go} />}
          {route === "lessons" && <>
            <h1 className="text-[18px] font-semibold">Lessons</h1>
            <LessonsScreen data={data} />
          </>}
        </div>
      </div>
    )
  }

  const agentKey = data.live
    ? `${data.live.scope.workspaceId}:${data.live.scope.agentId}:${data.live.site?.id ?? ""}`
    : data.agent.id
  return <AgentPage key={agentKey} data={data} route={route} go={go} website={website} />
}

/**
 * The retained-site notice for a losing bind. It names the site and origin
 * that were kept and the action that did not bind, and keeps the explicit
 * recovery available until the operator opens that site or dismisses it.
 */
function BindConflictNoticeCard({ notice, onOpen, onDismiss }: {
  notice: BindConflictNotice
  onOpen: () => void
  onDismiss: () => void
}) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-[#e7bfc3] bg-[#fdf0f1] p-2.5 text-[12.5px] text-[#9d2f3a] sm:flex-row sm:items-center">
      <p className="m-0 min-w-0 flex-1">
        Another submission connected this agent to <b>{notice.retainedName}</b>
        {notice.retainedOrigin ? ` (${notice.retainedOrigin})` : ""}. Your request did not bind {notice.rejectedLabel},
        and no change was made.
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Btn variant="secondary" onClick={onOpen}>Open the connected site</Btn>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded text-[12.5px] font-medium text-[#9d2f3a] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
        >
          Dismiss
        </button>
      </div>
    </div>
  )
}

function AgentStatus({ data }: { data: WebsiteAgentData }) {
  if (!data.error && data.loading) return <LoadingState label="Loading website agent" />
  return (
    <p role={data.error ? "alert" : "status"} className="text-[13px] text-muted-foreground">
      {data.error ?? "There is no website agent in this workspace."}
    </p>
  )
}

function AgentDirectory({ data, go }: { data: WebsiteAgentData; go: (r: WebsiteRoute) => void }) {
  const workspaceId = (data.demo ?? data.live)?.scope.workspaceId
  const currentId = data.agent.id
  const [opening, setOpening] = React.useState<string | null>(null)
  const [error, setError] = React.useState("")
  // Choosing a row shares the same scoped selection as Create, the binding
  // screen and the installation check. It is a convenience, not authorization.
  // Wait for the chosen agent to be visible before opening Overview: any
  // overlapping focus, visibility or interval refresh can replace the call
  // this click started. The in-memory handoff works when localStorage is
  // unavailable.
  const choose = async (agentId: string) => {
    if (!workspaceId || opening) return
    setError("")
    setOpening(agentId)
    try {
      await rememberWebsiteAgent(workspaceId, agentId)
      const ready = await waitForWebsiteAgent(workspaceId, agentId)
      if (!ready) {
        setError("The selected agent could not be opened. Try again.")
        return
      }
      go("home")
    } finally {
      setOpening(null)
    }
  }
  return (
    <section aria-labelledby="website-agents-title" className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto bg-background px-6 py-5">
      <h1 id="website-agents-title" className="text-[18px] font-semibold">Website assistants</h1>
      {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
      <Card>
        <div className="flex flex-col gap-1" aria-busy={opening ? "true" : undefined}>
          {data.empty && !data.loading && !data.error ? (
            <div className="flex flex-col items-start gap-2 py-2" data-testid="website-agents-empty">
              <p className="m-0 text-[14.5px] font-semibold">No assistants yet</p>
              <Sub>An assistant answers visitors on your website, day and night. Create one, teach it about your business, then add it to your site.</Sub>
              <Btn className="mt-1 h-10 px-4" onClick={() => go("create")}>New assistant</Btn>
            </div>
          ) : data.loading || data.empty || data.error ? <AgentStatus data={data} /> : data.agents.map((agent) => {
            const current = agent.id === currentId
            const pending = agent.id === opening
            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => void choose(agent.id)}
                disabled={!!opening}
                aria-current={current ? "true" : undefined}
                aria-busy={pending ? "true" : undefined}
                aria-label={`Open ${agent.name}`}
                className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-70 motion-reduce:transition-none aria-[current=true]:border-primary"
              >
                <AgentAvatar id={agent.id} name={agent.name} avatarUrl={agent.avatarUrl} accent={agent.accent} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold">{agent.name}</span>
                  <span className="block truncate text-[12.5px] text-muted-foreground">{agent.site || "Website setup pending"}</span>
                </span>
                {pending ? <Pill tone="info">Opening…</Pill> : current && <Pill tone="info">Current</Pill>}
                <Pill tone={agent.version ? "ok" : "plain"}>{agent.version ? `${agent.version} published` : "No active version"}</Pill>
              </button>
            )
          })}
        </div>
      </Card>
    </section>
  )
}

/**
 * The open assistant's picture and color: the same as its row in the nav and
 * the switcher (its first website with a picture). Before the directory has
 * it, the open website's Look.
 */
function currentLook(data: WebsiteAgentData): AgentLook {
  const entry = data.agents.find((agent) => agent.id === data.agent.id)
  if (entry && entry.avatarUrl !== undefined) return { avatarUrl: entry.avatarUrl ?? null, accent: entry.accent ?? null }
  const site = data.live?.site
  return agentLook(site ? [{ avatarUrl: site.avatar_url, accent: site.accent }] : [])
}

type ConfirmationRequest = {
  selection: VersionSelection | undefined
  opener: HTMLButtonElement
  origin: WebsiteScreen
}

function AgentPage({ data, route, go, website }: {
  data: WebsiteAgentData
  route: WebsiteScreen
  go: (r: WebsiteRoute) => void
  /** The Website tab's body, drawn by the view (it owns the bind notice). */
  website: React.ReactNode
}) {
  const [localName, setLocalName] = React.useState<string | null>(null)
  const [error, setError] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [confirmation, setConfirmation] = React.useState<ConfirmationRequest>()
  const name = localName ?? data.agent.name
  const [renaming, setRenaming] = React.useState(false)
  const nameProblem = renaming && data.live ? agentNameError(name) : null
  const [qaRunId, setQaRunId] = React.useState<string>()
  const [width, setWidth] = React.useState<number>(() => readTryWidth())
  const [locale, setLocale] = React.useState<TryLocale>(() => (
    typeof document !== "undefined" && /^vi(?:-|$)/i.test(document.documentElement.lang) ? "vi" : "en"
  ))
  const tryTrigger = React.useRef<HTMLButtonElement>(null)
  const tryOpener = React.useRef<HTMLElement | null>(null)
  const root = React.useRef<HTMLDivElement>(null)
  const [tabActions, setTabActions] = React.useState<HTMLDivElement | null>(null)
  const [available, setAvailable] = React.useState(0)
  const wide = useWideTryPanel()
  const viewport = useViewportWidth()
  const source = data.demo ?? data.live
  const qaScope = source?.site ? { ...source.scope, widgetId: source.site.id } : undefined
  const tab = route === "publish" ? confirmation?.origin ?? "versions" : route
  const publish = publishSummary(data)
  const activeTab = activeAgentTab(tab)
  const panelDefault = route === "home"
  const tryRoute = panelDefault || route === "test" || route === "versions"
  const { id, loading } = useSession()
  const userId = IS_MOCK ? "demo" : id
  const confirmed = !!userId && !!qaScope
  const [localPanel, setLocalPanel] = React.useState<boolean | null>(null)
  const defaultOpen = panelDefault && wide && !!qaScope
  const session = useTrySession(qaScope, tryRoute, localPanel ?? defaultOpen, userId, loading)
  const panelChoice = (confirmed ? session.panel : null) ?? localPanel
  const panelOpen = panelChoice ?? defaultOpen
  const tryOpen = tryRoute && panelOpen
  // Measure the portal content that actually sits beside the panel: it already
  // excludes the sidebar and rail, and follows the inline side panel. Before
  // the first measurement, assume the ordinary expanded sidebar and rail so
  // the first paint cannot overflow.
  const trySpace = available > 0 ? available : Math.max(0, viewport - 296)
  const panelWidth = clampTryWidth(width, trySpace)
  const changeWidth = (next: number, persist: boolean) => {
    const value = clampTryWidth(next, trySpace)
    setWidth(value)
    if (persist) writeTryWidth(value)
  }
  const resetWidth = () => {
    setWidth(TRY_PANEL.default)
    writeTryWidth(TRY_PANEL.default)
  }
  const setPanel = (open: boolean | null) => {
    if (confirmed) session.setPanel(open)
    else setLocalPanel(open)
  }
  const openTry = (opener?: HTMLElement) => {
    const focused = document.activeElement
    tryOpener.current = opener instanceof HTMLElement ? opener : focused instanceof HTMLElement ? focused : null
    setPanel(true)
  }
  const hideTry = () => {
    setPanel(false)
    requestAnimationFrame(() => {
      if (tryOpener.current?.isConnected) tryOpener.current.focus()
      else tryTrigger.current?.focus()
    })
  }
  React.useEffect(() => {
    const element = root.current
    if (!element) return
    const measure = () => setAvailable(Math.round(element.getBoundingClientRect().width))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const cancelRename = React.useRef(false)
  const saveName = async () => {
    setRenaming(false)
    if (!data.live) return
    const next = normalizeAgentName(name)
    if (cancelRename.current || agentNameError(name) || next === data.agent.name) {
      setLocalName(null)
      return
    }
    setSaving(true)
    setError("")
    try {
      await renameWebsiteAgent(data.live.scope, next)
    } catch (error) {
      setError(error instanceof Error ? error.message : "The agent name could not be saved.")
    } finally {
      setLocalName(null)
      setSaving(false)
    }
  }
  const openConfirmation = (version: string, opener: HTMLButtonElement) => {
    setConfirmation({ selection: data.live?.versions[version], opener, origin: route })
    go("publish")
  }
  const closeConfirmation = () => {
    if (window.location.hash !== websiteHash("publish")) return
    if (confirmation) window.history.back()
    else go("versions")
  }
  const restoreConfirmationFocus = () => {
    if (confirmation?.opener.isConnected && !confirmation.opener.disabled) confirmation.opener.focus()
    else root.current?.querySelector<HTMLElement>('nav a[aria-current="page"]')?.focus()
    setConfirmation((current) => current === confirmation ? undefined : current)
  }
  // The header's "Review & publish" opens the review dialog (publish/); the
  // mock fixture has no real draft and opens Versions.
  const [review, setReview] = React.useState<HTMLButtonElement | null>(null)
  const [reviewTab, setReviewTab] = React.useState<"review" | "history">("review")
  const openReview = (tab: "review" | "history") => (opener: HTMLButtonElement) => {
    setReviewTab(tab)
    if (source) setReview(opener)
    else go("versions")
  }
  const editable = canEditContent(data.role)
  const reviewPublish = editable ? openReview("review") : undefined
  const selection = confirmation?.selection ?? Object.values(data.live?.versions ?? {}).find((version) => version.action === "publish")

  return (
    <div ref={root} className="flex h-full min-h-0 bg-background">
      <div className="flex min-w-0 flex-1 flex-col">
        <AgentHeader
          avatar={<AgentAvatar id={data.agent.id} name={name} {...currentLook(data)} />}
          title={<>
            {/* Renaming puts the field exactly on the name's box (the name sizes it), so nothing in the header moves. */}
            <span className={cn("relative flex min-w-0 max-w-[28rem]", renaming && "min-w-40")}>
              <h1 title={name} className={cn("m-0 min-w-0 truncate text-[16px] leading-6 font-semibold", renaming && "invisible")}>{name.trim() ? name : "\u00a0"}</h1>
              {renaming && (
                <input
                  autoFocus
                  value={name}
                  title={name}
                  onChange={(e) => setLocalName(e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={saveName}
                  maxLength={data.live ? AGENT_NAME_MAX : undefined}
                  aria-invalid={Boolean(nameProblem)}
                  aria-describedby="agent-name-count"
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && data.live) cancelRename.current = true
                    if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur()
                  }}
                  aria-label="Assistant name"
                  className="absolute inset-0 m-0 size-full min-w-0 rounded-sm border-0 bg-transparent p-0 text-[16px] leading-6 font-semibold text-foreground outline-2 outline-offset-2 outline-primary aria-invalid:outline-destructive"
                />
              )}
              {/* Under the name, over the tab row: the header itself keeps its height. */}
              {renaming && (
                <span id="agent-name-count" role="status" className={cn("pointer-events-none absolute top-full left-0 z-10 mt-2 rounded-md border bg-popover px-1.5 py-0.5 text-[11.5px] whitespace-nowrap tabular-nums shadow-md", nameProblem ? "text-destructive" : "text-muted-foreground")}>
                  {nameProblem ?? `${[...name].length}/${AGENT_NAME_MAX}`}
                </span>
              )}
            </span>
            {editable && data.live && (
              <button type="button" disabled={saving || renaming} onClick={() => { cancelRename.current = false; setRenaming(true) }} title="Rename" aria-label="Rename assistant"
                className={cn("grid size-7 shrink-0 place-items-center rounded-md text-faint hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary", renaming && "invisible")}><PencilIcon className="size-3.5" aria-hidden /></button>
            )}
          </>}
          status={statusSummary(data)}
          publish={data.demo && !data.versions.rows.length ? undefined : publish}
          onReviewPublish={reviewPublish}
          onVersionHistory={openReview("history")}
        >
          <AgentTabs name={name} active={activeTab} actions={<>
            <div ref={setTabActions} className="flex shrink-0 items-center gap-1.5 empty:hidden" />
            {/* Narrow screens open the test chat as a sheet from here; wide ones use the rail on the right. */}
            {!tryOpen && tryRoute && !wide && source && (
              <button type="button" ref={tryTrigger} onClick={(event) => openTry(event.currentTarget)} aria-controls="try-panel"
                aria-label={TRY_CHAT.open} title={TRY_CHAT.open} className={cn(TAB_BTN, TAB_SECONDARY)}>
                <MessageSquareIcon className="size-4" aria-hidden /><span className={NARROW_ICON} aria-hidden>{TRY_CHAT.label}</span>
              </button>
            )}
          </>} />
        </AgentHeader>
        <TabActionsSlot value={tabActions}>

        {(error || data.error) && (route === "inbox" || route === "website" || route === "knowledge" || route === "behaviour") && (
          <p role="alert" className="shrink-0 px-4 pt-3 text-[13px] text-destructive md:px-6">{error || data.error}</p>
        )}
        {route === "website" && <div className="min-h-0 flex-1">{website}</div>}
        {route === "knowledge" && <div className="min-h-0 flex-1"><KnowledgeScreen data={data} /></div>}
        {route === "behaviour" && <div className="min-h-0 flex-1"><BehaviourScreen data={data} /></div>}
        {route !== "inbox" && route !== "website" && route !== "knowledge" && route !== "behaviour" && <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex min-w-0 flex-col gap-4 px-4 py-5 md:px-6">
            {(error || data.error) && <p role="alert" className="text-[13px] text-destructive">{error || data.error}</p>}
            {route === "home" && <HomeScreen data={data} onReviewPublish={reviewPublish} />}
            {tab === "test" && <TestScreen scope={qaScope} name={name} savedRunId={qaRunId} onSavedRunUsed={() => setQaRunId(undefined)} go={go} />}
            {tab === "versions" && <VersionsScreen data={data} onConfirm={openConfirmation}
              tryDraft={route === "versions" && !session.lookupError ? session.catalog?.versions.draft : null}
              tryBusy={!!session.busy} onTryDraft={(draft, opener) => {
                session.requestSelection(draft)
                openTry(opener)
              }} />}
          </div>
        </div>}
        </TabActionsSlot>
      </div>

      {!tryOpen && tryRoute && wide && source && (
        <RailButton ref={tryTrigger} side="right" label={TRY_CHAT.label} action={TRY_CHAT.open} controls="try-panel"
          onOpen={openTry} className="w-11 shrink-0 border-l" />
      )}

      {source && tryOpen && wide && <TrySeparator width={panelWidth} available={trySpace} onChange={changeWidth} onReset={resetWidth}
        label={locale === "vi" ? "Điều chỉnh độ rộng bảng Try" : "Resize Try panel"} />}
      {source && <LiveTryPanel session={session} scope={qaScope} name={name} wide={wide} open={tryOpen} width={panelWidth}
        focusOnOpen={panelChoice === true} onHide={hideTry} locale={locale} onLocale={setLocale}
        onSaved={(id) => { setQaRunId(id); go("test") }} />}

      {review && source && <ReviewPublishDialog scope={source.scope} widgetId={data.live?.site?.id} initialTab={reviewTab} readOnly={!editable}
        onClose={() => setReview(null)} onOpenTests={() => { setReview(null); go("test") }} onOpenKnowledge={() => { setReview(null); go("knowledge") }}
        onRestoreFocus={() => { if (review.isConnected) review.focus() }} />}
      {route === "publish" && <PublishDialog data={data} selection={selection} onClose={closeConfirmation}
        onRestoreFocus={restoreConfirmationFocus}
        onCompare={() => go("sync")}
        onOpenQa={(id) => { setQaRunId(id); go("test") }} />}
    </div>
  )
}
