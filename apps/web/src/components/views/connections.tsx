"use client"

import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import { AlertTriangleIcon, CalendarIcon, CheckCircle2Icon, CheckIcon, ChevronDownIcon, ClockIcon, FolderOpenIcon, ShieldCheckIcon, XIcon } from "lucide-react"
import { PROVIDERS } from "@/lib/mock"
import { cn } from "@/lib/utils"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { useAgents } from "@/lib/data/use-agents"
import { providersFromAgents } from "@/lib/data/live-model"
import { subscribeToTable, useLiveRows } from "@/lib/data/realtime"
import { PROVIDERS_INFO, connectErrorText, isConnectProvider, type ConnectProvider } from "@/lib/connect/catalog"
import { fetchConnectStatus, type ConnectStatus } from "@/lib/connect/client"
import { STATE_LABEL, providerCard, type CardState, type ConnectionRow, type ProviderCard, type SavedCredential } from "@/lib/connect/view"
import { PLATFORM_LABEL } from "@/lib/data/strategy"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { ConnectDialog } from "./connect-dialog"
import { CalendarSyncRow } from "./calendar-sync"
import { AppsKeysPanel } from "./website-agents/websites/apps-keys"
import { setPrimaryFacebookPage } from "@/lib/data/google-calendar"

/**
 * The prototype's campaign channels that have no integration card, for
 * NEXT_PUBLIC_MOCK=1 only (social platforms show on their own card).
 */
const MOCK_CHANNELS: ChannelItem[] = [{ key: "landing", name: "Website sign-up form", sub: "workoptional.ai · webhook to leads", campaigns: 1, status: "live" }]
/** Mock mode: how many campaigns use each platform. */
const MOCK_USAGE: Record<string, number> = { facebook: 1, linkedin: 1 }
/** The prototype's media rows, for NEXT_PUBLIC_MOCK=1 only. */
const MEDIA = [
  { name: "Image generation", sub: "Returns branded placeholder cards" },
  { name: "Video generation", sub: "Returns a 30s placeholder" },
]

/** Mock mode: one Facebook Page connected, LinkedIn and Drive not yet. */
const MOCK_ROWS: ConnectionRow[] = [
  {
    id: "mock-fb",
    provider: "facebook",
    kind: "page",
    external_account_id: "1",
    display_name: "WorkOptional",
    handle: null,
    avatar_url: null,
    capabilities: ["analyze", "publish", "comments"],
    status: "connected",
    status_reason: null,
    expires_at: null,
    updated_at: "2026-12-10T00:00:00Z",
  },
]

type ConnectData = {
  rows: ConnectionRow[]
  status: ConnectStatus | null
  /** Why the server status is missing (no server in the static demo, not signed in…). */
  statusError: string | null
  loading: boolean
  reload: () => void
}

function useConnectData(): ConnectData {
  const client = getClient()
  const [rows, setRows] = React.useState<ConnectionRow[]>(IS_MOCK ? MOCK_ROWS : [])
  const [status, setStatus] = React.useState<ConnectStatus | null>(null)
  const [statusError, setStatusError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(!IS_MOCK)
  const [tick, setTick] = React.useState(0)
  const reload = React.useCallback(() => setTick((t) => t + 1), [])

  React.useEffect(() => {
    if (!client) return
    let active = true
    void (async () => {
      const [{ data }, s] = await Promise.all([client.from("connections").select("*"), fetchConnectStatus()])
      if (!active) return
      setRows((data ?? []) as ConnectionRow[])
      if (s.ok) {
        setStatus(s)
        setStatusError(null)
      } else setStatusError(s.error)
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [client, tick])

  // A connection changed (callback, disconnect, the worker marking one expired): read again.
  React.useEffect(() => {
    if (!client) return
    return subscribeToTable(client, "connections", () => reload())
  }, [client, reload])

  return { rows, status, statusError, loading, reload }
}

/** `?connected=` / `?connect_error=` from the OAuth round trip, read once and cleared from the URL. */
function readConnectResult(): { ok: boolean; text: string } | null {
  if (typeof window === "undefined") return null
  const q = new URLSearchParams(window.location.search)
  const connected = q.get("connected")
  const failed = q.get("connect_error")
  if (!connected && !failed) return null
  const provider = q.get("provider") ?? connected
  const name = isConnectProvider(provider) ? PROVIDERS_INFO[provider].name : "The platform"
  return connected
    ? { ok: true, text: `${name} is connected. The crew can use it now; publishing still waits for your approval.` }
    : { ok: false, text: `${name}: ${connectErrorText(failed)}` }
}

/** `?connected=` / `?connect_error=` from the OAuth round trip, read once and cleared from the URL. */
function useConnectResult(): [{ ok: boolean; text: string } | null, () => void] {
  const [result, setResult] = React.useState(readConnectResult)
  React.useEffect(() => {
    if (!/[?&](connected|connect_error)=/.test(window.location.search)) return
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash || "#connections"}`)
  }, [])
  return [result, () => setResult(null)]
}

/** Social platforms: they get an integration card, so their campaign channels are counted there. */
const CARD_PLATFORMS = new Set(["linkedin", "facebook", "instagram", "x", "google"])

type ChannelItem = { key: string; name: string; sub: string; campaigns: number; status: "live" | "paused" }

/** The pill every integration card, channel and provider uses. */
type Tone = "success" | "warning" | "danger" | "neutral" | "muted"
const TONE: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-destructive",
  neutral: "bg-muted text-muted-foreground",
  muted: "bg-muted text-faint",
}
const STATE_TONE: Record<CardState, Tone> = {
  connected: "success",
  limited: "warning",
  needs_attention: "warning",
  expired: "danger",
  setup_needed: "warning",
  not_connected: "neutral",
  revoked: "neutral",
}

function StatusPill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap", TONE[tone])}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  )
}

/** Brand tile for every integration (the connect dialog keeps its own smaller mark). */
function BrandTile({ id, className }: { id: string; className?: string }) {
  const m: Record<string, { t: string; c: string }> = {
    linkedin: { t: "in", c: "bg-[#0a66c2] text-white" },
    facebook: { t: "f", c: "bg-[#1877f2] text-white" },
    google: { t: "G", c: "border bg-background text-[#1a73e8]" },
    instagram: { t: "IG", c: "bg-gradient-to-br from-[#feda75] via-[#d62976] to-[#4f5bd5] text-white text-[13px]" },
    x: { t: "X", c: "bg-foreground text-background" },
  }
  const v = m[id] ?? { t: id.slice(0, 1).toUpperCase(), c: "bg-muted text-muted-foreground" }
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg text-[16px] font-bold", v.c, className)} aria-hidden>{v.t}</span>
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function ConnectionsView() {
  const crew = useAgents()
  const data = useConnectData()
  const [result, clearResult] = useConnectResult()
  const [dialog, setDialog] = React.useState<{ provider: ConnectProvider; advanced: boolean } | null>(null)
  const [tab, setTab] = React.useState<"channels" | "apps">("channels")

  // `#connections:apps` opens the Apps & keys tab (deep links and QA screenshots).
  React.useEffect(() => {
    const sync = () => setTab(window.location.hash.includes(":apps") ? "apps" : "channels")
    sync()
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [])
  const selectTab = (next: "channels" | "apps") => {
    setTab(next)
    try {
      window.history.replaceState(null, "", next === "apps" ? "#connections:apps" : "#connections")
    } catch {
      // The tab state already changed; the hash is only for refresh and deep links.
    }
  }

  // Live: the channels the workspace's campaigns actually use (campaign_channels).
  const { rows: channelRows, loading: channelsLoading } = useLiveRows("campaign_channels")
  // How many campaigns use each platform (shown on its card).
  const usage = React.useMemo(() => {
    if (IS_MOCK) return MOCK_USAGE
    const by = new Map<string, Set<string>>()
    for (const c of channelRows) by.set(c.kind, (by.get(c.kind) ?? new Set()).add(c.campaign_id))
    return Object.fromEntries([...by].map(([k, v]) => [k, v.size])) as Record<string, number>
  }, [channelRows])
  // Channels without an integration card (landing page, email…), one row per channel.
  const channels: ChannelItem[] = React.useMemo(() => {
    if (IS_MOCK) return MOCK_CHANNELS
    const by = new Map<string, { rows: typeof channelRows }>()
    for (const c of channelRows) {
      if (CARD_PLATFORMS.has(c.kind)) continue
      const key = `${c.kind}:${c.handle ?? c.name}`
      by.set(key, { rows: [...(by.get(key)?.rows ?? []), c] })
    }
    return [...by].map(([key, { rows }]) => {
      const c = rows[0]!
      const label = PLATFORM_LABEL[c.kind]
      return {
        key,
        name: label ?? c.name,
        sub: [label && c.name !== label ? c.name : null, c.handle, c.cadence].filter(Boolean).join(" · "),
        campaigns: new Set(rows.map((r) => r.campaign_id)).size,
        status: rows.every((r) => r.status === "paused") ? "paused" : "live",
      }
    })
  }, [channelRows])
  // Mock mode lists the prototype's providers. Live mode lists what the agents rows actually use.
  const aiProviders = IS_MOCK
    ? PROVIDERS.map((p) => ({ id: p.id, name: p.name, models: p.models, status: p.status }))
    : providersFromAgents(crew).map((p) => ({ id: p.id, name: p.name, models: p.models, status: p.status }))

  const credentials: SavedCredential[] = data.status?.credentials ?? []
  const cards = Object.fromEntries(
    (["linkedin", "facebook", "google"] as const).map((p) => [p, providerCard(p, data.rows, IS_MOCK || Boolean(data.status?.providers[p].ready), credentials)]),
  ) as Record<ConnectProvider, ProviderCard>
  const open = dialog ? cards[dialog.provider] : null
  const live = Object.values(cards).filter(isConnected).length
  const total = Object.keys(cards).length + SOON.length

  return (
    <TooltipProvider>
    <div className="h-full overflow-y-auto">
      <div className="@container mx-auto max-w-[1200px] px-4 py-6 md:px-6 md:py-8">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">Connections</h1>
            {tab === "channels" && (
              <p className="mt-0.5 text-[13.5px] text-muted-foreground">Connect your accounts. The crew only does what you allow, and every post and reply waits for your approval.</p>
            )}
          </div>
          {tab === "channels" && (
            <div className="flex items-center gap-2.5 rounded-lg border bg-card px-3 py-1.5 text-[12.5px]" aria-label={`${live} of ${total} integrations connected`}>
              <span className="flex gap-1" aria-hidden>
                {Array.from({ length: total }, (_, i) => <span key={i} className={cn("h-1.5 w-3 rounded-full", i < live ? "bg-success" : "bg-border")} />)}
              </span>
              <span><b className="font-semibold tabular-nums">{data.loading ? "–" : live}</b> <span className="text-muted-foreground">of {total} connected</span></span>
            </div>
          )}
        </header>

        <div role="tablist" aria-label="Connections sections" className="mt-4 flex gap-4 border-b text-[13.5px]">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "channels"}
            onClick={() => selectTab("channels")}
            className={cn("-mb-px pb-2", tab === "channels" ? "border-b-2 border-foreground font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            Channels
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "apps"}
            onClick={() => selectTab("apps")}
            className={cn("-mb-px pb-2", tab === "apps" ? "border-b-2 border-foreground font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            Apps &amp; keys
          </button>
        </div>

        {tab === "apps" ? (
          <div className="mt-5">
            <AppsKeysPanel />
          </div>
        ) : (
          <>
        {result && (
          <div role="status" className={cn("mt-5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[13px]", result.ok ? "border-success/40 bg-success-soft" : "border-destructive/30 bg-danger-soft")}>
            {result.ok ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" />}
            <p className="flex-1">{result.text}</p>
            <button onClick={clearResult} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><XIcon className="size-4" /></button>
          </div>
        )}
        {!IS_MOCK && data.statusError === "no_server" && (
          <p className="mt-5 rounded-lg border bg-muted/40 px-3 py-2 text-[12.5px] text-muted-foreground">This copy of the app has no server (static export), so accounts cannot be connected here. Use the deployed app or <code>pnpm dev</code>.</p>
        )}

        <Group title="Integrations">
          <div className="grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-3">
            {(["linkedin", "facebook", "google"] as const).map((p) => (
              <IntegrationCard key={p} card={cards[p]} loading={data.loading} campaigns={usage[p] ?? 0} onOpen={(advanced) => setDialog({ provider: p, advanced })} />
            ))}
            {SOON.map((s) => <SoonCard key={s.id} {...s} />)}
          </div>
        </Group>

        <div className="grid gap-x-6 @5xl:grid-cols-2">
          <Group title="Campaign channels" hint="Where campaigns collect sign-ups, besides the platforms above.">
            <List>
              {channels.map((c) => (
                <ListRow key={c.key} tile={<BrandTile id={c.key.split(":")[0]!} className="size-8 text-[13px]" />} name={c.name} sub={c.sub || `Used in ${plural(c.campaigns, "campaign")}`} meta={c.sub ? plural(c.campaigns, "campaign") : undefined}>
                  <StatusPill tone={c.status === "live" ? "success" : "neutral"}>{c.status === "live" ? "Live" : "Paused"}</StatusPill>
                </ListRow>
              ))}
              {channels.length === 0 && <p className="px-4 py-3 text-[13px] text-muted-foreground">{channelsLoading ? <LoadingState label="Loading channels" size="compact" /> : "No other channels yet. A landing page or email list shows here when a campaign uses one."}</p>}
            </List>
          </Group>
          <div>
            <Group title="AI providers" hint="The models the crew runs on.">
              <List>
                {aiProviders.map((p) => (
                  <ListRow key={p.id} tile={<BrandTile id={p.id} className="size-8 text-[13px]" />} name={p.name} sub={p.models.length ? undefined : "Self-hosted · for local models"} subNode={p.models.length ? <ModelsButton models={p.models} /> : undefined}>
                    <StatusPill tone={p.status === "connected" ? "success" : "neutral"}>{p.status === "connected" ? "Connected" : "Not set"}</StatusPill>
                  </ListRow>
                ))}
              </List>
            </Group>
            {IS_MOCK && (
              <Group title="Media">
                <List>
                  {MEDIA.map((m) => (
                    <ListRow key={m.name} tile={<BrandTile id={m.name} className="size-8 text-[13px]" />} name={m.name} sub={m.sub}>
                      <StatusPill tone="warning">Mock</StatusPill>
                    </ListRow>
                  ))}
                </List>
              </Group>
            )}
          </div>
        </div>
          </>
        )}
      </div>

      {open && (
        <ConnectDialog
          key={open.provider}
          card={open}
          open
          onOpenChange={(o) => !o && setDialog(null)}
          credentials={credentials}
          redirectUri={data.status?.providers[open.provider].redirectUri ?? null}
          workspaceId={data.status?.workspaceId ?? null}
          demo={IS_MOCK}
          advancedFirst={dialog?.advanced ?? false}
          onChanged={data.reload}
        />
      )}
    </div>
    </TooltipProvider>
  )
}

/** Platforms with a card but no connect flow yet. */
const SOON = [
  { id: "instagram", name: "Instagram", description: "Publish posts and reels to a professional account linked to your Facebook Page." },
  { id: "x", name: "X", description: "Post and reply on X through the pay-per-use API." },
]

const NAME: Record<ConnectProvider, string> = { linkedin: "LinkedIn", facebook: "Facebook", google: "Google" }
const DESCRIPTION: Record<ConnectProvider, string> = {
  linkedin: "Post to your personal profile after you approve each post.",
  facebook: "Publish to your Pages, read reach and draft replies to comments.",
  google: "Share the Drive files you pick with the crew and keep a posting calendar.",
}

function isConnected(card: ProviderCard) {
  return card.accounts.length > 0 || card.pastedPageToken
}

/** Shared frame: logo, name, pill, two-line description, body, footer pinned to the bottom. */
function CardFrame({ id, name, pill, description, children, footer, dim }: { id: string; name: string; pill: React.ReactNode; description: string; children?: React.ReactNode; footer: React.ReactNode; dim?: boolean }) {
  return (
    <article className="flex min-w-0 flex-col rounded-xl border bg-card p-4">
      <div className="flex items-center gap-3">
        <BrandTile id={id} className={cn(dim && "opacity-60")} />
        <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{name}</h3>
        {pill}
      </div>
      <p className="mt-3 line-clamp-2 min-h-[38px] text-[12.5px] leading-[19px] text-muted-foreground">{description}</p>
      <div className="flex flex-1 flex-col">{children}</div>
      <div className="mt-4 flex min-h-8 items-center gap-3 border-t pt-3">{footer}</div>
    </article>
  )
}

function IntegrationCard({ card, loading, campaigns, onOpen }: { card: ProviderCard; loading: boolean; campaigns: number; onOpen: (advanced: boolean) => void }) {
  const info = PROVIDERS_INFO[card.provider]
  const connected = isConnected(card)
  const granted = info.capabilities.filter((c) => c.available && card.capabilities.includes(c.id))
  const offered = info.capabilities.filter((c) => c.available)
  const approval = granted.some((c) => c.approval)
  const expiring = card.daysLeft !== null && card.daysLeft <= info.warnDays
  const account = card.accounts[0]

  const action =
    card.state === "setup_needed" ? (
      <Button size="sm" variant="outline" onClick={() => onOpen(true)}>Set up</Button>
    ) : card.state === "expired" ? (
      <Button size="sm" onClick={() => onOpen(false)}>Reconnect</Button>
    ) : card.state === "needs_attention" ? (
      <Button size="sm" onClick={() => onOpen(false)}>Fix</Button>
    ) : connected ? (
      <Button size="sm" variant="outline" onClick={() => onOpen(false)}>Manage</Button>
    ) : (
      <Button size="sm" onClick={() => onOpen(false)}>Connect</Button>
    )

  return (
    <CardFrame
      id={card.provider}
      name={NAME[card.provider]}
      description={DESCRIPTION[card.provider]}
      pill={loading ? <StatusPill tone="muted">Checking…</StatusPill> : <StatusPill tone={STATE_TONE[card.state]}>{STATE_LABEL[card.state]}</StatusPill>}
      footer={
        <>
          {action}
          <span className="ml-auto truncate text-[12px] text-faint">{campaigns > 0 ? `Used in ${plural(campaigns, "campaign")}` : connected ? "Not used by a campaign yet" : ""}</span>
        </>
      }
    >
      {connected && card.accounts.length > 1 ? (
        <AccountList accounts={card.accounts} provider={card.provider} />
      ) : connected ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-lg bg-muted/50 px-2.5 py-2">
          <Avatar className="size-7">
            {account?.avatarUrl && <AvatarImage src={account.avatarUrl} alt="" />}
            <AvatarFallback className="text-[12px] font-semibold">{(account?.name ?? "P").slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13px] font-medium">{account ? account.name : "Page access token"}</div>
            <div className="truncate text-[11.5px] text-muted-foreground">{account ? account.sub || "Connected account" : "Saved under For developers"}</div>
          </div>
        </div>
      ) : null}

      {card.provider === "google" ? (
        <GoogleFeatures card={card} connected={connected} onOpen={() => onOpen(false)} />
      ) : (
        <Permissions caps={connected ? granted : offered} on={connected} />
      )}

      {connected && approval && (
        <p className="mt-3 flex items-center gap-1.5 text-[12px] text-muted-foreground"><ShieldCheckIcon className="size-3.5 shrink-0 text-success" />Posts and replies wait for your approval</p>
      )}
      {expiring && (
        <p className="mt-2 flex items-center gap-1.5 text-[12px] text-warning">
          <ClockIcon className="size-3.5 shrink-0" />
          {card.daysLeft === 0 ? "Expired: reconnect to keep posting." : `Reconnect needed in ${plural(card.daysLeft ?? 0, "day")}.`}
        </p>
      )}
      {card.state === "setup_needed" && (
        <p className="mt-3 flex items-start gap-1.5 text-[12px] text-muted-foreground"><AlertTriangleIcon className="mt-px size-3.5 shrink-0 text-warning" />The {info.name} app keys are missing on the server. Ask the app owner, or use your own app.</p>
      )}
    </CardFrame>
  )
}

/** Several accounts (e.g. Facebook Pages): stacked avatars + count, the full list in a popover. */
function AccountList({ accounts, provider }: { accounts: ProviderCard["accounts"]; provider: string }) {
  const facebook = provider === "facebook"
  const noun = facebook ? "Page" : "account"
  const primary = facebook ? (accounts.find((a) => a.primary) ?? null) : null
  // Primary first, so its avatar leads the stack.
  const ordered = primary ? [primary, ...accounts.filter((a) => a !== primary)] : accounts
  const [busy, setBusy] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const pick = async (id: string) => {
    setBusy(id)
    setError(await setPrimaryFacebookPage(id))
    setBusy(null)
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="mt-4 flex w-full items-center gap-2.5 rounded-lg bg-muted/50 px-2.5 py-2 text-left hover:bg-muted">
          <div className="flex -space-x-2">
            {ordered.slice(0, 4).map((a) => (
              <Avatar key={a.id} className="size-7 ring-2 ring-card">
                {a.avatarUrl && <AvatarImage src={a.avatarUrl} alt="" />}
                <AvatarFallback className="text-[11px] font-semibold">{a.name.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
            ))}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13px] font-medium">{plural(accounts.length, noun)}</div>
            <div className="truncate text-[11.5px] text-muted-foreground">
              {facebook ? (primary ? `Posts to ${primary.name}` : "Pick the Page to post to") : accounts.map((a) => a.name).join(", ")}
            </div>
          </div>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-1.5">
        {facebook && <p className="px-2 pb-1.5 pt-1 text-[11.5px] text-muted-foreground">The crew posts to the Page you pick. Posts still wait for your approval.</p>}
        <ul>
          {ordered.map((a) => {
            const row = (
              <>
                <Avatar className="size-6">
                  {a.avatarUrl && <AvatarImage src={a.avatarUrl} alt="" />}
                  <AvatarFallback className="text-[10px] font-semibold">{a.name.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 truncate text-[13px]">{a.name}</span>
                {facebook ? (
                  a.primary ? (
                    <span className="flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-success"><CheckIcon className="size-3.5" />Posts here</span>
                  ) : (
                    <span className="shrink-0 text-[11.5px] text-muted-foreground">{busy === a.id ? "Saving…" : "Use"}</span>
                  )
                ) : (
                  <span className={cn("size-1.5 shrink-0 rounded-full", a.status === "connected" ? "bg-success" : "bg-warning")} />
                )}
              </>
            )
            return (
              <li key={a.id}>
                {facebook && !a.primary ? (
                  <button type="button" disabled={busy !== null} onClick={() => void pick(a.id)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-muted disabled:opacity-60">{row}</button>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-md px-2 py-1.5">{row}</div>
                )}
              </li>
            )
          })}
        </ul>
        {error && <p className="px-2 pt-1 text-[11.5px] text-destructive">{error}</p>}
      </PopoverContent>
    </Popover>
  )
}

/** "3 permissions" plus up to three of them; the rest in a tooltip. Not connected: what it can do. */
function Permissions({ caps, on }: { caps: { id: string; label: string }[]; on: boolean }) {
  if (caps.length === 0) return null
  const shown = caps.slice(0, 3)
  const rest = caps.slice(3)
  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 text-[11.5px] font-medium text-faint">
        {on ? plural(caps.length, "permission") : "Can be allowed to"}
        {rest.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" className="ml-auto font-normal text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground">+{rest.length} more</button>
            </TooltipTrigger>
            <TooltipContent>{rest.map((c) => c.label).join(" · ")}</TooltipContent>
          </Tooltip>
        )}
      </div>
      <ul className="mt-1.5 space-y-1">
        {shown.map((c) => (
          <li key={c.id} className={cn("flex min-w-0 items-center gap-1.5 text-[12.5px]", !on && "text-muted-foreground")}>
            <CheckIcon className={cn("size-3.5 shrink-0", on ? "text-success" : "text-faint")} />
            <span className="truncate">{c.label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Google: Drive and the posting calendar as two small rows. */
function GoogleFeatures({ card, connected, onOpen }: { card: ProviderCard; connected: boolean; onOpen: () => void }) {
  const live = connected && card.state !== "expired"
  const drive = live && card.capabilities.includes("drive_read")
  return (
    <div className="mt-4 divide-y rounded-lg border">
      <div className="flex min-w-0 items-center gap-2.5 px-2.5 py-2">
        <FolderOpenIcon className={cn("size-4 shrink-0", drive ? "text-success" : "text-faint")} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[12.5px] font-medium">Drive files</div>
          <div className="truncate text-[11.5px] text-muted-foreground">{drive ? "Reads only the files you pick" : live ? "Not allowed for this account" : "Not connected"}</div>
        </div>
        {drive && <button onClick={onOpen} className="shrink-0 text-[12px] font-medium text-primary hover:underline">Pick files</button>}
      </div>
      {live && card.calendar ? (
        <CalendarSyncRow sync={card.calendar} onReconnect={onOpen} className="px-2.5 py-2" />
      ) : (
        <div className="flex min-w-0 items-center gap-2.5 px-2.5 py-2">
          <CalendarIcon className="size-4 shrink-0 text-faint" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-[12.5px] font-medium">Posting calendar</div>
            <div className="truncate text-[11.5px] text-muted-foreground">Not connected</div>
          </div>
        </div>
      )}
    </div>
  )
}

function SoonCard({ id, name, description }: { id: string; name: string; description: string }) {
  return (
    <CardFrame
      id={id}
      name={name}
      description={description}
      dim
      pill={<StatusPill tone="muted">Coming soon</StatusPill>}
      footer={<Button size="sm" variant="outline" disabled>Coming soon</Button>}
    />
  )
}

function ModelsButton({ models }: { models: readonly string[] }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex items-center gap-0.5 text-[12px] text-muted-foreground hover:text-foreground">
          {plural(models.length, "model")}<ChevronDownIcon className="size-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        <ul className="space-y-0.5">
          {models.map((m) => <li key={m} className="truncate rounded px-2 py-1 font-mono text-[12px] hover:bg-muted">{m}</li>)}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-[12px] font-semibold tracking-wide text-faint uppercase">{title}</h2>
        {hint && <p className="text-[12px] text-faint">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function List({ children }: { children: React.ReactNode }) {
  return <div className="divide-y rounded-xl border bg-card">{children}</div>
}

function ListRow({ tile, name, sub, subNode, meta, children }: { tile: React.ReactNode; name: string; sub?: string; subNode?: React.ReactNode; meta?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3 px-4 py-3">
      {tile}
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-[13.5px] font-medium">{name}</div>
        {subNode ?? (sub && <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{sub}</div>)}
      </div>
      {meta && <span className="hidden shrink-0 text-[12px] text-faint sm:inline">{meta}</span>}
      {children}
    </div>
  )
}
