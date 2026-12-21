"use client"

import { runDemo } from "@/lib/mock/demo-runner"

// Onboarding step 3: connect the accounts the crew will work with. Which ones
// are recommended, and why, comes from recommendConnections (pure, tested).
// Connect opens the existing ConnectDialog. Always skippable: nothing is
// required here (app keys may be missing, LinkedIn/Meta reviews pending).

import { LoadingState } from "../ui/loading-state"
import { connectionKey, demoConnections } from "@/lib/mock/demo-onboarding"
import * as React from "react"
import { AlertTriangleIcon, ArrowLeftIcon, ArrowRightIcon, CheckCircle2Icon, ClipboardIcon, KeyRoundIcon, Loader2Icon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConnectDialog, ProviderMark } from "@/components/views/connect-dialog"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { subscribeToTable } from "@/lib/data/realtime"
import { useProjects, type Project } from "@/lib/data/projects"
import { PROVIDERS_INFO, type ConnectProvider } from "@/lib/connect/catalog"
import { fetchConnectStatus, type ConnectStatus } from "@/lib/connect/client"
import { STATE_LABEL, providerCard, type CardState, type ConnectionRow, type ProviderCard, type SavedCredential } from "@/lib/connect/view"
import { recommendConnections, type Recommendation } from "@/lib/onboarding/recommend"
import { cn } from "@/lib/utils"
import type { MockProject } from "./onboarding-flow"

/** The connections rows (RLS) and the server's setup status, read again on every change. */
function useConnections(): { rows: ConnectionRow[]; status: ConnectStatus | null; loading: boolean; reload: () => void } {
  const client = getClient()
  const [rows, setRows] = React.useState<ConnectionRow[]>([])
  const [status, setStatus] = React.useState<ConnectStatus | null>(null)
  const [loading, setLoading] = React.useState(!IS_MOCK)
  const [tick, setTick] = React.useState(0)
  const reload = React.useCallback(() => setTick((t) => t + 1), [])
  React.useEffect(() => {
    if (!client) return
    let live = true
    void (async () => {
      const [{ data }, s] = await Promise.all([client.from("connections").select("*"), fetchConnectStatus()])
      if (!live) return
      setRows((data ?? []) as ConnectionRow[])
      setStatus(s.ok ? s : null)
      setLoading(false)
    })()
    return () => {
      live = false
    }
  }, [client, tick])
  React.useEffect(() => {
    if (!client) return
    return subscribeToTable(client, "connections", () => reload())
  }, [client, reload])
  return { rows, status, loading, reload }
}

/** "Crew will: Publish posts (Zip, after approval) · …" from the capabilities ticked by default. */
export function crewWill(provider: ConnectProvider): string[] {
  return PROVIDERS_INFO[provider].capabilities
    .filter((c) => c.available && c.defaultOn)
    .map((c) => `${c.label} (${[c.agents.join(", "), c.approval ? "after approval" : ""].filter(Boolean).join(", ")})`)
}

const CONNECTED: CardState[] = ["connected", "limited", "needs_attention"]

function mockCard(provider: ConnectProvider, on: boolean): ProviderCard {
  const card = providerCard(provider, [], true, [])
  return on ? { ...card, state: "connected", accounts: [{ id: `mock-${provider}`, name: provider === "linkedin" ? "San Eng / WorkOptional.ai" : "WorkOptional.ai", sub: null, avatarUrl: null, status: "connected", capabilities: [], daysLeft: null, primary: false }] } : card
}

export function StepConnect({
  mock,
  projectName,
  onBack,
  onContinue,
  onLater,
}: {
  mock: MockProject | null
  projectName?: string
  onBack: () => void
  onContinue: (skipped: boolean) => Promise<string | null>
  onLater: () => void
}) {
  const { projects } = useProjects()
  const project: Partial<Project> | undefined = IS_MOCK
    ? mock
      ? { goal: mock.form.goal, channels: mock.form.channels, hasDriveDocs: mock.form.hasDriveDocs, website: mock.form.website, detectedSocials: [{ provider: "facebook", url: "https://www.facebook.com/workoptional" }], references: [] }
      : undefined
    : projects.find((p) => p.active)
  const data = useConnections()
  const [mockOn, setMockOn] = React.useState<string[]>(IS_MOCK ? demoConnections : [])
  const [progress, report] = React.useState("")
  const [dialog, setDialog] = React.useState<{ provider: ConnectProvider; advanced: boolean } | null>(null)
  const [busy, setBusy] = React.useState<"continue" | "skip" | null>(null)
  const [error, setError] = React.useState("")
  const [copied, setCopied] = React.useState(false)

  const credentials: SavedCredential[] = data.status?.credentials ?? []
  const cards = Object.fromEntries(
    (["linkedin", "facebook", "google"] as const).map((p) => [
      p,
      IS_MOCK ? mockCard(p, mockOn.includes(p)) : providerCard(p, data.rows, Boolean(data.status?.providers[p].ready), credentials),
    ]),
  ) as Record<ConnectProvider, ProviderCard>
  const recs = recommendConnections({
    detectedSocials: project?.detectedSocials,
    channels: project?.channels,
    goal: project?.goal,
    pageUrl: project?.pageUrl,
    website: project?.website,
    references: project?.references,
    hasDriveDocs: project?.hasDriveDocs,
  })
  const noneReady = !IS_MOCK && !data.loading && (["linkedin", "facebook", "google"] as const).every((p) => cards[p].state === "setup_needed")
  const anyConnected = mockOn.length > 0 || (["linkedin", "facebook", "google"] as const).some((p) => CONNECTED.includes(cards[p].state))
  const open = dialog ? cards[dialog.provider] : null

  const connectDemo = async (provider: ConnectProvider | "website") => {
    if (progress || mockOn.includes(provider)) return
    const name = provider === "website" ? "Website Assistant" : PROVIDERS_INFO[provider].name
    await runDemo([`Connecting ${name}…`, provider === "website" ? "Verifying workoptional.ai…" : "Verifying page access…"], report)
    const next = [...mockOn, provider]
    setMockOn(next)
    sessionStorage.setItem(connectionKey, JSON.stringify(next))
    report("")
  }
  const connect = (provider: ConnectProvider, advanced = false) => {
    if (IS_MOCK) {
      void connectDemo(provider)
      return
    }
    setDialog({ provider, advanced })
  }

  const go = async (skipped: boolean) => {
    setBusy(skipped ? "skip" : "continue")
    setError("")
    const e = await onContinue(skipped)
    if (e) {
      setBusy(null)
      setError(e)
    }
  }

  const copyNote = async () => {
    const text = `Hi, could you add the app keys for LinkedIn, Facebook and Google Drive on our Revenues Rocket server, so I can connect our accounts${projectName ? ` for ${projectName}` : ""}? Thanks!`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setError("Could not copy. Ask your admin to set up the app keys for connections.")
    }
  }

  return (
    <section data-testid="onboarding-connect">
      <h1 className="font-serif text-[26px] font-medium tracking-tight sm:text-[30px]">Connect the accounts your crew will work with</h1>
      <p className="mt-1 text-[14px] text-muted-foreground">Nothing is posted without your approval in the Inbox. You can skip this and connect later.</p>

      {noneReady && (
        <div className="mt-5 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 text-[13px]" data-testid="ob-connect-not-setup">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
          <p className="flex-1">Connections are not set up on this server yet. You can continue and connect later, or use your own app keys.</p>
          <button onClick={() => void copyNote()} className="flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">
            <ClipboardIcon className="size-3.5" /> {copied ? "Copied" : "Copy a note for your admin"}
          </button>
        </div>
      )}

      <h2 className="mt-6 text-[11.5px] font-semibold tracking-wide text-faint uppercase">{recs.generic ? "Recommended" : `Recommended for ${projectName ?? "your project"}`}</h2>
      <div className="mt-2 divide-y overflow-hidden rounded-xl border bg-card" data-testid="ob-recommended">
        {data.loading ? (
          <LoadingState label="Checking accounts" size="compact" />
        ) : (
          recs.recommended.map((r) => <ProviderRow key={r.provider} rec={r} card={cards[r.provider]} onConnect={connect} />)
        )}
        {IS_MOCK && <div className="flex items-center justify-between gap-2 px-4 py-4 text-sm">
          <span>Website Assistant · Coco on workoptional.ai</span>
          <Button size="sm" disabled={!!progress || mockOn.includes("website")} onClick={() => void connectDemo("website")}>{mockOn.includes("website") ? "Connected" : "Connect"}</Button>
        </div>}
      </div>
      {IS_MOCK && (progress || mockOn.length > 0) && <p role="status" className="mt-2 text-sm">{progress || "Connected — crew drafts only, publishing waits for your approval."}</p>}

      {(recs.other.length > 0 || recs.comingSoon.length > 0) && (
        <>
          <h2 className="mt-6 text-[11.5px] font-semibold tracking-wide text-faint uppercase">Other accounts</h2>
          <div className="mt-2 divide-y overflow-hidden rounded-xl border bg-card" data-testid="ob-other">
            {!data.loading && recs.other.map((p) => <ProviderRow key={p} rec={{ provider: p, reasons: [] }} card={cards[p]} onConnect={connect} compact />)}
            {recs.comingSoon.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3 text-[13.5px]">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-[13px] font-bold text-muted-foreground">{{ x: "X", instagram: "IG", youtube: "YT", tiktok: "TT" }[c.id]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.name}</span>
                  <span className={cn("block text-[12.5px] text-muted-foreground", !c.shareKit && "truncate")}>{c.shareKit ? `${c.reason}.` : `${c.reason}. We noted it.`}</span>
                </span>
                <Badge variant="secondary">{c.shareKit ? "Share kit" : "Coming soon"}</Badge>
              </div>
            ))}
          </div>
        </>
      )}

      {error && <p className="mt-3 text-[13px] text-destructive" role="alert">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-10 flex flex-col gap-2 border-t bg-background/95 p-3 backdrop-blur md:static md:mt-6 md:flex-row md:items-center md:border-0 md:bg-transparent md:p-0">
        <Button variant="ghost" onClick={onBack} disabled={busy !== null} className="hidden md:inline-flex">
          <ArrowLeftIcon /> Back
        </Button>
        <span className="hidden flex-1 md:block" />
        <Button onClick={() => void go(false)} disabled={busy !== null || !!progress} className="order-1 w-full md:order-3 md:w-auto" data-testid="ob-connect-continue">
          {busy === "continue" && <Loader2Icon className="animate-spin" />} Continue <ArrowRightIcon />
        </Button>
        <div className="order-2 flex items-center justify-center gap-4 md:contents">
          <Button variant="ghost" onClick={onBack} disabled={busy !== null} className="md:hidden">
            <ArrowLeftIcon /> Back
          </Button>
          <Button variant={anyConnected ? "ghost" : "outline"} onClick={() => void go(true)} disabled={busy !== null} className="md:order-2" data-testid="ob-connect-skip">
            {busy === "skip" && <Loader2Icon className="animate-spin" />} Skip for now
          </Button>
          <Button variant="ghost" onClick={onLater} disabled={busy !== null} className="md:hidden">
            Finish later
          </Button>
        </div>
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
          returnTo="onboarding"
          onChanged={data.reload}
        />
      )}
    </section>
  )
}

function ProviderRow({ rec, card, onConnect, compact }: { rec: Recommendation; card: ProviderCard; onConnect: (p: ConnectProvider, advanced?: boolean) => void; compact?: boolean }) {
  const info = PROVIDERS_INFO[rec.provider]
  const will = crewWill(rec.provider)
  const connected = CONNECTED.includes(card.state)
  const [more, setMore] = React.useState(false)
  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start" data-testid={`ob-provider-${rec.provider}`} data-state={card.state}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <ProviderMark provider={rec.provider} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-medium">{info.name}</span>
            {card.state !== "not_connected" && (
              <Badge variant={connected ? "default" : "secondary"} className={cn(card.state === "connected" && "bg-success text-white", card.state === "setup_needed" && "bg-warning-soft text-warning")}>
                {connected && <CheckCircle2Icon />} {STATE_LABEL[card.state]}
                {connected && card.accounts[0] ? ` · ${card.accounts[0].name}` : ""}
              </Badge>
            )}
          </div>
          {rec.reasons.length > 0 && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{rec.reasons.join(" · ")}</p>}
          {!compact && will.length > 0 && (
            <>
              <p className="mt-1 hidden text-[12.5px] text-muted-foreground sm:block">Crew will: {will.join(" · ")}</p>
              <button onClick={() => setMore((m) => !m)} className="mt-1 text-[12.5px] text-primary sm:hidden" aria-expanded={more}>
                {will.length} thing{will.length === 1 ? "" : "s"} the crew will do {more ? "▴" : "▾"}
              </button>
              {more && (
                <ul className="mt-1 list-disc pl-4 text-[12.5px] text-muted-foreground sm:hidden">
                  {will.map((w) => <li key={w}>{w}</li>)}
                </ul>
              )}
            </>
          )}
          {card.state === "setup_needed" && <p className="mt-1 text-[12.5px] text-muted-foreground">The app keys are missing on the server. Ask your admin, or use your own keys.</p>}
          {card.state === "limited" && <p className="mt-1 text-[12.5px] text-muted-foreground">Some permissions were not granted. Open it to grant the rest.</p>}
        </div>
      </div>
      <div className="flex shrink-0 gap-2 sm:pt-0.5">
        {card.state === "setup_needed" ? (
          <Button size="sm" variant="outline" onClick={() => onConnect(rec.provider, true)}>
            <KeyRoundIcon /> Use your own keys
          </Button>
        ) : IS_MOCK && connected ? null : connected || card.state === "expired" ? (
          <Button size="sm" variant="outline" onClick={() => onConnect(rec.provider)}>
            {card.state === "limited" ? "Grant the rest" : card.state === "expired" ? "Reconnect" : "Manage"}
          </Button>
        ) : (
          <Button size="sm" onClick={() => onConnect(rec.provider)} data-testid={`ob-connect-${rec.provider}`}>
            Connect
          </Button>
        )}
      </div>
    </div>
  )
}
