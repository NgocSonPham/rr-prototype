"use client"

import { LoadingState } from "../../../ui/loading-state"
import * as React from "react"
import { cn } from "@/lib/utils"
import { copyPrompt, type McpPlatform } from "@/lib/mcp/prompt"
import { useWebsiteAgent } from "@/lib/data/website-agents"
import { canEditGeneral } from "@/lib/project-settings"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { createMcpToken, listMcpTokens, revokeMcpToken } from "@/lib/data/websites"
import { Btn, Card, CardTitle, Pill } from "../ui"
import { LinkButton, useCopy } from "./shared"
import { advanceWriteEpoch, readIsCurrent, scopedValue, signedAppsKeysState, withoutScope } from "./apps-keys-state"

const PROMPT_PLATFORMS: { label: string; platform: McpPlatform }[] = [
  { label: "Claude", platform: "claude" },
  { label: "ChatGPT", platform: "chatgpt" },
  { label: "Grok Bot", platform: "grok" },
  { label: "Cursor", platform: "other" },
]

const APP_COLS = "md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_140px_90px]"
const TOKEN_COLS = "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_120px_120px_70px]"

/**
 * The Apps & keys tab of Setup › Connections (#193, B38): connected apps,
 * access tokens and the MCP/REST endpoints with a copy-ready prompt per tool.
 */
export function AppsKeysPanel() {
  const data = useWebsiteAgent()
  // Tokens are owner/admin only; the database hides them from other roles.
  // Until the role is known (still loading) the controls stay, disabled.
  const canTokens = canEditGeneral(data.role)
  const roleKnown = data.role !== undefined
  const w = data.website
  const [apps, setApps] = React.useState(w.apps)
  const [tokens, setTokens] = React.useState(IS_MOCK ? w.tokens : null)
  // The scope the loaded rows belong to. Rows from a previous workspace are
  // not rendered for the current one while its own read is pending.
  const [tokensKey, setTokensKey] = React.useState<string | null>(IS_MOCK ? "mock" : null)
  // Read errors, action status and the one-time token result carry the scope
  // they belong to, so a refresh or an in-flight write for another workspace
  // or agent never shows under the selected one.
  const [readError, setReadError] = React.useState<Record<string, string>>({})
  const [actionError, setActionError] = React.useState<Record<string, string>>({})
  const [created, setCreated] = React.useState<Record<string, string>>({})
  const [connectNote, setConnectNote] = React.useState(false)
  // Each scope's token write is tracked on its own, so two agents or
  // workspaces can have actions in flight at once and a scope stays busy until
  // its own write settles. The ref is the synchronous guard; the state drives
  // the UI.
  const [pending, setPending] = React.useState<Record<string, boolean>>({})
  const pendingRef = React.useRef<Record<string, boolean>>({})
  // A write advances its scope's epoch. A token read applies only if no write
  // for that scope started or settled since it was issued, so a refresh that
  // began earlier can never paint over fresher action results.
  const writeEpoch = React.useRef<Record<string, number>>({})
  const scope = data.live?.scope
  const client = getClient()
  const scopeKey = scope ? `${scope.workspaceId}:${scope.agentId}` : ""
  // The store can replace the scope while a write is still in flight; read it
  // at completion time so the result stays with the scope that started it.
  const scopeRef = React.useRef(scopeKey)
  React.useEffect(() => { scopeRef.current = scopeKey }, [scopeKey])
  const mcpEndpoint = IS_MOCK || scope ? w.endpoints.mcp : ""
  const error = scopedValue(actionError, scopeKey) ?? scopedValue(readError, scopeKey) ?? ""
  const createdToken = scopedValue(created, scopeKey)
  const actionPending = !!pending[scopeKey]
  const tokenRows = IS_MOCK || tokensKey === scopeKey ? tokens : null
  const signed = IS_MOCK ? null : signedAppsKeysState({
    agentLoading: !!data.loading,
    hasScope: !!scope,
    tokensLoaded: tokensKey === scopeKey && tokens !== null,
    tokenError: error,
  })
  const { copied, copy } = useCopy()

  React.useEffect(() => {
    if (IS_MOCK || !client || !scope) return
    const key = `${scope.workspaceId}:${scope.agentId}`
    const startedAt = writeEpoch.current[key] ?? 0
    let active = true
    void listMcpTokens(client, scope).then(
      (rows) => {
        // Drop a read that a newer write for this scope has overtaken.
        if (!active || !readIsCurrent(writeEpoch.current, key, startedAt)) return
        setTokens(rows)
        setTokensKey(key)
        // A successful read recovers the scope: the earlier failure is gone
        // even though the tab was never reloaded.
        setReadError((previous) => withoutScope(previous, key))
      },
      (error: Error) => {
        if (!active || !readIsCurrent(writeEpoch.current, key, startedAt)) return
        setTokens(null)
        setTokensKey(key)
        setReadError((previous) => ({ ...previous, [key]: error.message }))
      },
    )
    return () => { active = false }
  }, [client, scope])

  const changeTokens = async (id?: string) => {
    // Guard synchronously so a quick second click cannot start a parallel
    // write in the same scope, while another scope stays free to act.
    if (!client || !scope || pendingRef.current[scopeKey]) return
    const key = scopeKey
    pendingRef.current = { ...pendingRef.current, [key]: true }
    setPending(pendingRef.current)
    // Reads issued before this write are stale now; the follow-up read below
    // is the authority for this scope.
    writeEpoch.current = advanceWriteEpoch(writeEpoch.current, key)
    setActionError((previous) => withoutScope(previous, key))
    setCreated((previous) => withoutScope(previous, key))
    try {
      if (id) {
        await revokeMcpToken(client, scope, id)
        if (scopeRef.current === key) setTokens((rows) => rows?.filter((row) => row.id !== id) ?? [])
      } else {
        // Keep the one-time value with this scope until another action there.
        const value = await createMcpToken(client, scope)
        setCreated((previous) => ({ ...previous, [key]: value }))
      }
      // The write has settled, so reads that started while it ran are stale too.
      writeEpoch.current = advanceWriteEpoch(writeEpoch.current, key)
      const settledAt = writeEpoch.current[key] ?? 0
      const rows = await listMcpTokens(client, scope)
      // Apply the delayed read only to the scope that started the write and
      // only while no newer write overtook it. A new scope keeps its own rows,
      // scope key and error state.
      if (scopeRef.current !== key || !readIsCurrent(writeEpoch.current, key, settledAt)) return
      setTokens(rows)
      setTokensKey(key)
      setReadError((previous) => withoutScope(previous, key))
    } catch (error) {
      // Recorded against the scope that started the write, so it is not lost
      // when the operator is on another scope and never shows there.
      setActionError((previous) => ({ ...previous, [key]: error instanceof Error ? error.message : "The access tokens could not be updated." }))
    } finally {
      pendingRef.current = { ...pendingRef.current, [key]: false }
      setPending(pendingRef.current)
    }
  }

  const newToken = () => {
    if (!IS_MOCK) return void changeTokens()
    const suffix = Math.random().toString(36).slice(2, 8)
    const full = `rr_at_${suffix}${Math.random().toString(36).slice(2, 10)}`
    setTokens((rows) => [
      { id: `new-${suffix}`, name: "New token", scope: "Drafts on Consultant", token: `rr_at_…${full.slice(-4)}`, lastUsed: "never" },
      ...(rows ?? []),
    ])
    setCreated((previous) => ({ ...previous, [scopeKey]: full }))
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="flex-1">Connected apps</CardTitle>
          {IS_MOCK ? (
            <Btn variant="secondary" onClick={() => setConnectNote((v) => !v)}>
              Connect an app
            </Btn>
          ) : (
            <Btn variant="secondary" disabled title="App connections are not available yet">
              Connect an app
            </Btn>
          )}
        </div>
        {IS_MOCK && connectNote && (
          <p className="m-0 text-[12.5px] text-muted-foreground">Connecting opens the app&apos;s sign-in page; you approve the access it asks for.</p>
        )}
        {!IS_MOCK && (
          <p className="m-0 text-[12.5px] text-muted-foreground">
            Connected apps aren&apos;t available yet, so no app list is shown.
          </p>
        )}
        {IS_MOCK && (
          <>
            <div className={cn("hidden gap-2.5 border-b pb-1.5 text-[11.5px] text-faint md:grid", APP_COLS)}>
              <span>App</span>
              <span>Access</span>
              <span>Last used</span>
              <span />
            </div>
            {apps.map((a) => (
              <div key={a.id} className={cn("grid grid-cols-1 gap-1.5 border-b border-border/50 py-1.5 text-[13px] md:items-center md:gap-2.5 md:border-0 md:py-0", APP_COLS)}>
                <span className="min-w-0">
                  <span className="font-medium">{a.name}</span> <Pill className="align-middle">{a.badge}</Pill>
                  <span className="block text-[12px] text-faint">{a.by}</span>
                </span>
                <span className="min-w-0 break-words">{a.access}</span>
                <span className="text-muted-foreground">{a.lastUsed}</span>
                <button type="button" onClick={() => setApps((rows) => rows.filter((x) => x.id !== a.id))} className="text-left text-destructive hover:underline">
                  Disconnect
                </button>
              </div>
            ))}
            {apps.length === 0 && <p className="m-0 text-[13px] text-muted-foreground">No app is connected.</p>}
          </>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="flex-1">Access tokens</CardTitle>
          {(canTokens || !roleKnown) && <Btn onClick={newToken} disabled={!canTokens || actionPending || (!IS_MOCK && !scope)}>+ New token</Btn>}
        </div>
        <div className={cn("hidden gap-2.5 border-b pb-1.5 text-[11.5px] text-faint md:grid", TOKEN_COLS)}>
          <span>Name</span>
          <span>Scope</span>
          <span>Token</span>
          <span>Last used</span>
          <span />
        </div>
        {(error || data.error) && <p role="alert" className="m-0 text-[13px] text-destructive">{error || data.error}</p>}
        {tokenRows?.map((t) => (
          <div key={t.id} className={cn("grid grid-cols-1 gap-1.5 border-b border-border/50 py-1.5 text-[13px] md:items-center md:gap-2.5 md:border-0 md:py-0", TOKEN_COLS)}>
            <span className="min-w-0 break-words">{t.name}</span>
            <span className="min-w-0 break-words text-muted-foreground">{t.scope}</span>
            <span className="font-mono text-[12px]">{t.token}</span>
            <span className="text-muted-foreground">{t.lastUsed}</span>
            {canTokens ? (
              <button type="button" disabled={actionPending} onClick={() => IS_MOCK ? setTokens((rows) => rows?.filter((x) => x.id !== t.id) ?? []) : void changeTokens(t.id)} className="text-left text-destructive hover:underline">
                Revoke
              </button>
            ) : <span />}
          </div>
        ))}
        {!IS_MOCK && signed?.tokens === "loading" && <LoadingState label="Loading tokens" size="compact" />}
        {!IS_MOCK && signed?.tokens === "unavailable" && (
          <p className="m-0 text-[13px] text-muted-foreground">Access tokens are unavailable until a website agent is selected.</p>
        )}
        {tokenRows?.length === 0 && (IS_MOCK || signed?.tokens === "ready") && (
          <p className="m-0 text-[13px] text-muted-foreground">{canTokens || !roleKnown ? "No tokens yet." : "Only an owner or admin can see, create and revoke access tokens."}</p>
        )}
        {(!signed || signed.tokens !== "unavailable") && (
          <div className="text-[12px] text-faint">Shown once when created. Stored as a hash.</div>
        )}
        {createdToken && (
          <div role="status" className="rounded-[10px] border border-success/40 bg-success-soft px-2.5 py-2 text-[12.5px] text-foreground">
            New token: <code className="font-mono">{createdToken}</code>. Copy it now — it is shown once.
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Endpoints</CardTitle>
        <div className="grid grid-cols-1 items-center gap-2.5 text-[13px] md:grid-cols-[110px_minmax(0,1fr)_auto]">
          <span className="text-muted-foreground">MCP</span>
          <span className="min-w-0 break-all font-mono text-[12.5px]">
            {mcpEndpoint || (signed?.endpoint === "loading" ? "Loading…" : "Unavailable")}
          </span>
          <LinkButton disabled={!mcpEndpoint} onClick={() => copy("mcp", mcpEndpoint)}>{copied === "mcp" ? "Copied" : "Copy"}</LinkButton>

          <span className="text-muted-foreground">REST API</span>
          {IS_MOCK ? (
            <>
              <span className="min-w-0 break-all font-mono text-[12.5px]">{w.endpoints.rest}</span>
              <LinkButton>Docs</LinkButton>
            </>
          ) : (
            <>
              <span className="min-w-0 text-muted-foreground">Not available yet</span>
              <span />
            </>
          )}

          <span className="text-muted-foreground">Webhooks</span>
          {IS_MOCK ? (
            <>
              <span className="min-w-0 text-muted-foreground">{w.endpoints.webhooks}</span>
              <LinkButton>Add</LinkButton>
            </>
          ) : (
            <>
              <span className="min-w-0 text-muted-foreground">Not available yet</span>
              <span />
            </>
          )}
        </div>
        {!IS_MOCK && (
          <div className="text-[12px] text-faint">
            {signed?.endpoint === "ready"
              ? "MCP works today. A REST API, webhooks and connected apps are not available yet."
              : signed?.endpoint === "loading"
                ? "Loading the MCP endpoint…"
                : "MCP and access tokens are unavailable until a website agent is selected."}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t pt-2.5 text-[13px]">
          <span className="text-muted-foreground">Copy prompt for</span>
          {PROMPT_PLATFORMS.map((p) => (
            <LinkButton
              key={p.platform}
              disabled={!mcpEndpoint}
              onClick={() => copy(p.platform, copyPrompt(p.platform, { url: mcpEndpoint, agentName: data.agent.name }))}
            >
              {copied === p.platform ? `${p.label} · Copied` : p.label}
            </LinkButton>
          ))}
        </div>
      </Card>
    </div>
  )
}