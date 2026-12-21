"use client"

// Project settings › AI tools: connect Grok (or another MCP client) to this
// project, and project tokens for tools that send a bearer header. Grok signs
// in with OAuth (/oauth/authorize); the token list never shows those grants.

import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import { cn } from "@/lib/utils"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { createMcpToken, listMcpTokens, revokeMcpToken } from "@/lib/data/websites"
import { copyPrompt } from "@/lib/mcp/prompt"
import type { WebsiteData } from "@/lib/mock/website-agent"
import { Btn, Card, CardTitle, Sub } from "./website-agents/ui"
import { useCopy } from "./website-agents/websites/shared"

const TOKEN_COLS = "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px_minmax(0,0.8fr)_60px]"

/**
 * The MCP URL clients must use: the `resource` of the protected resource
 * metadata, so it always matches the issuer the OAuth flow checks (APP_URL or
 * the Vercel production domain), even when this page is open on another alias.
 */
function useMcpUrl(): string {
  const [url, setUrl] = React.useState("")
  React.useEffect(() => {
    let active = true
    const fallback = `${window.location.origin}/api/mcp`
    if (IS_MOCK) { void Promise.resolve().then(() => setUrl(fallback)); return }
    fetch("/.well-known/oauth-protected-resource")
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { resource?: unknown } | null) => {
        if (active) setUrl(typeof body?.resource === "string" && /^https?:\/\//.test(body.resource) ? body.resource : fallback)
      })
      .catch(() => { if (active) setUrl(fallback) })
    return () => { active = false }
  }, [])
  return url
}

/** `editable`: owner or admin. Other roles connect Grok (editors) but never see or create project tokens. */
export function AiToolsTab({ workspaceId, editable }: { workspaceId: string; editable: boolean }) {
  const url = useMcpUrl()
  const { copied, copy } = useCopy()
  const client = getClient()
  const [tokens, setTokens] = React.useState<WebsiteData["tokens"] | null>(client ? null : [])
  const [created, setCreated] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")

  // Bumped after each write so the list is read again.
  const [version, setVersion] = React.useState(0)
  React.useEffect(() => {
    if (!client || !editable) return
    let active = true
    listMcpTokens(client, { workspaceId }).then(
      (rows) => { if (active) { setTokens(rows); setError("") } },
      (e: Error) => { if (active) setError(e.message) },
    )
    return () => { active = false }
  }, [client, workspaceId, version, editable])

  const change = async (id?: string) => {
    if (!client || busy) return
    setBusy(true)
    setError("")
    setCreated("")
    try {
      if (id) await revokeMcpToken(client, { workspaceId }, id)
      else setCreated(await createMcpToken(client, { workspaceId }))
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : "The access tokens could not be updated.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Card className="gap-3 p-5">
        <div>
          <CardTitle>Connect Grok</CardTitle>
          <Sub>Grok can read your assistants and push drafts to them over MCP. It never publishes.</Sub>
        </div>
        <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border bg-background px-3 py-2">
          <span className="basis-full text-[12.5px] text-muted-foreground sm:basis-auto">MCP server URL</span>
          <code data-testid="mcp-url" className="min-w-0 flex-1 font-mono text-[12.5px] break-all">{url || "…"}</code>
          <Btn variant="secondary" className="h-9" disabled={!url} onClick={() => copy("url", url)}>{copied === "url" ? "Copied ✓" : "Copy"}</Btn>
        </div>
        <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-[13px]">
          <li>In Grok, open Settings › Connect Apps and scroll down to Add a custom connector.</li>
          <li>Type a name, paste the MCP server URL and add the connector.</li>
          <li>Grok opens WorkOptional: sign in, choose this project and click Allow.</li>
        </ol>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3">
          <Btn variant="secondary" className="h-9" disabled={!url} onClick={() => copy("steps", copyPrompt("grok", { url, agentName: "" }))}>
            {copied === "steps" ? "Copied ✓" : "Copy steps"}
          </Btn>
          <span className="text-[12px] text-faint">Claude and ChatGPT connect the same way with a custom connector.</span>
        </div>
      </Card>

      <Card className="gap-3 p-5">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <CardTitle>Project tokens</CardTitle>
            <Sub>For the xAI API and tools that send an Authorization header: <code className="font-mono text-[12px]">Bearer rr_mcp_…</code></Sub>
          </div>
          {editable && <Btn className="h-9" onClick={() => void change()} disabled={busy || !client}>{busy ? "Working…" : "+ New token"}</Btn>}
        </div>
        {created && (
          <div role="status" className="rounded-[10px] border border-success/40 bg-success-soft px-3 py-2 text-[12.5px] break-all">
            New token: <code className="font-mono">{created}</code>{" "}
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => copy("token", created)}>{copied === "token" ? "Copied ✓" : "Copy"}</button>
            <span className="block text-muted-foreground">Copy it now. It is shown once.</span>
          </div>
        )}
        {error && <p role="alert" className="m-0 text-[13px] text-destructive">{error}</p>}
        {!editable ? (
          <p className="m-0 text-[13px] text-muted-foreground">Only an owner or admin can see, create and revoke project tokens.</p>
        ) : tokens === null ? (
          <LoadingState label="Loading tokens" size="compact" />
        ) : tokens.length === 0 ? (
          <p className="m-0 text-[13px] text-muted-foreground">No tokens yet.</p>
        ) : (
          <div className="flex flex-col text-[13px]">
            <div className={cn("hidden gap-2.5 border-b pb-1.5 text-[11.5px] text-faint sm:grid", TOKEN_COLS)}>
              <span>Name</span><span>Access</span><span>Token</span><span>Last used</span><span />
            </div>
            {tokens.map((t) => (
              <div key={t.id} className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 border-b border-border/50 py-2 last:border-0 sm:items-center", TOKEN_COLS)}>
                <span className="min-w-0 truncate font-medium">{t.name}</span>
                <button type="button" disabled={busy} onClick={() => void change(t.id)} className="row-span-2 self-center justify-self-end text-destructive hover:underline disabled:opacity-50 sm:order-last sm:row-span-1 sm:justify-self-start">
                  Revoke
                </button>
                <span className="min-w-0 truncate text-muted-foreground">{t.scope}</span>
                <span className="font-mono text-[12px] text-muted-foreground sm:text-foreground">{t.token}</span>
                <span className="text-[12px] text-faint sm:text-[13px] sm:text-muted-foreground">{t.lastUsed === "never" ? "Never used" : t.lastUsed}</span>
              </div>
            ))}
          </div>
        )}
        <span className="text-[12px] text-faint">Stored as a hash. Revoking stops the token at once.</span>
      </Card>
    </>
  )
}
