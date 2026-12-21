"use client"

import type { Database } from "@rr/db"
import { embedSnippet } from "@/lib/widget-core"
import { WEBSITE_AGENT, type WebsiteData } from "@/lib/mock/website-agent"
import { getClient } from "./client"
import { validCostCap } from "./website-settings"
import type { SiteRow } from "./website-site"

type Client = NonNullable<ReturnType<typeof getClient>>
export type WebsiteLook = WebsiteData["look"] & { avatarUrl?: string; customLauncher?: string }
export type WidgetPatch = Partial<Pick<Database["public"]["Tables"]["chat_widgets"]["Update"],
  "allowed_patterns" | "daily_cost_cap_usd" | "enabled" | "name" | "accent" | "avatar_url" |
  "launcher_icon" | "launcher_label" | "greeting" | "suggested_questions" | "reactions_enabled" | "greeting_rules" | "greeting_seconds" | "chat_links" | "panel_style"
>>

export function siteDomains(site: SiteRow): string[] {
  if (site.allowed_patterns.length) return site.allowed_patterns
  return [...new Set(site.allowed_origins.flatMap((origin) => {
    try { return [new URL(origin).hostname] } catch { return [] }
  }))]
}

export function currency(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)
}

export function mapWebsite(site: SiteRow, agentName: string, liveVersion: string, used: number): WebsiteData & { look: WebsiteLook } {
  const mock = WEBSITE_AGENT.website
  const origin = window.location.origin
  const script = embedSnippet(origin, site.id)
  const launcherIcon = mock.look.launcherIcons.indexOf(site.launcher_icon)
  return {
    ...mock,
    // Connected apps have no signed store yet: never spread the prototype's
    // Grok Bot fixture into live state. Tokens are loaded separately.
    apps: [],
    status: { widgetOn: site.enabled },
    general: {
      ...mock.general,
      answeredBy: agentName,
      answeredByNote: liveVersion ? `${liveVersion} live · change the version in` : "Choose a live version in",
      allowedDomains: siteDomains(site),
      costCap: site.daily_cost_cap_usd,
      costUsed: used,
      costNote: site.daily_cost_cap_usd === null
        ? `${currency(used)} USD used today · Unlimited`
        : `${currency(used)} of ${currency(site.daily_cost_cap_usd)} USD used today · over the cap, automatic replies stop`,
    },
    look: {
      ...mock.look,
      name: site.name,
      color: site.accent,
      avatarUrl: imageUrl(site.avatar_url),
      launcherIcon: Math.max(0, launcherIcon),
      customLauncher: launcherIcon < 0 ? imageUrl(site.launcher_icon) : undefined,
      launcherLabel: site.launcher_label,
      greeting: site.greeting,
      suggestedQuestions: site.suggested_questions,
    },
    install: {
      ...mock.install,
      appId: site.id,
      snippets: mock.install.snippets.map(({ id, label, code }) => ({
        id, label,
        instructions: id === "html" || id === "react" ? undefined : code.split("\n")[0],
        code: id === "react"
          ? [
            'import { useEffect } from "react"', "", "useEffect(() => {",
            '  const s = document.createElement("script")',
            `  s.src = "${origin}/widget.js"`,
            `  s.setAttribute("data-rr-widget", "${site.id}")`,
            "  s.async = true", "  document.body.appendChild(s)",
            "  return () => s.remove()", "}, [])",
          ].join("\n")
          : script,
      })),
    },
    endpoints: { ...mock.endpoints, mcp: `${origin}/api/mcp` },
    tokens: [],
  }
}

export async function saveWebsite(site: SiteRow, patch: WidgetPatch): Promise<void> {
  const client = getClient()
  if (!client) return
  if (patch.daily_cost_cap_usd !== undefined && !validCostCap(patch.daily_cost_cap_usd)) {
    throw new Error("Enter an amount in USD, for example 5 or 12.50, or choose Unlimited.")
  }
  // The widget falls back to legacy origins when the last pattern is removed.
  const values = patch.allowed_patterns === undefined ? patch : { ...patch, allowed_origins: [] }
  const update = client.from("chat_widgets").update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", site.id).eq("workspace_id", site.workspace_id)
  if (patch.reactions_enabled !== undefined || patch.greeting_rules !== undefined) {
    if (!site.agent_id) throw new Error("Choose a site with a website agent.")
    update.eq("agent_id", site.agent_id)
  }
  const { error } = await update.select("id").single()
  if (error) throw new Error("Website settings could not be saved.")
}

export function imageUrl(url: string | null): string | undefined {
  if (url && /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[a-z0-9+/=]+$/i.test(url)) return url
  if (url?.startsWith("https://") && !/[\s"'()\\]/.test(url)) return url
}

export function readLookImage(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type) || file.size > 128 * 1024) {
    return Promise.reject(new Error("Choose a PNG, JPEG, WebP or SVG up to 128 KB."))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("The image could not be read."))
    reader.onload = () => {
      const url = typeof reader.result === "string" && imageUrl(reader.result)
      if (url) resolve(url)
      else reject(new Error("The image could not be read."))
    }
    reader.readAsDataURL(file)
  })
}

/** An assistant's tokens (agentId set), or the whole project's (Project settings › AI tools). */
type TokenScope = { workspaceId: string; agentId?: string; agentName?: string }

export async function listMcpTokens(client: Client, scope: TokenScope): Promise<WebsiteData["tokens"]> {
  let query = client.from("mcp_tokens")
    .select("id, name, agent_id, token_hint, last_used_at, expires_at")
    .eq("workspace_id", scope.workspaceId)
  if (scope.agentId) query = query.or(`agent_id.is.null,agent_id.eq.${scope.agentId}`)
  const [{ data, error }, names] = await Promise.all([
    query.is("revoked_at", null).order("created_at", { ascending: false }),
    scope.agentId ? null : client.from("website_agents").select("id, name").eq("workspace_id", scope.workspaceId),
  ])
  if (error || names?.error) throw new Error("Access tokens could not be loaded.")
  const agentName = (id: string) => scope.agentName ?? names?.data.find((agent) => agent.id === id)?.name ?? "one assistant"
  return data.filter((row) => !row.expires_at || Date.parse(row.expires_at) > Date.now()).map((row) => ({
    id: row.id,
    name: row.name,
    scope: row.agent_id ? `Drafts on ${agentName(row.agent_id)}` : scope.agentId ? "All website agents" : "All assistants",
    token: row.token_hint,
    lastUsed: row.last_used_at ? new Date(row.last_used_at).toLocaleString() : "never",
  }))
}

export async function createMcpToken(client: Client, scope: TokenScope): Promise<string> {
  const { data, error: sessionError } = await client.auth.getSession()
  if (sessionError || !data.session) throw new Error("Sign in to create an access token.")
  const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  const token = `rr_mcp_${hex(crypto.getRandomValues(new Uint8Array(24)))}`
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))
  const { error } = await client.from("mcp_tokens").insert({
    workspace_id: scope.workspaceId,
    agent_id: scope.agentId ?? null,
    name: scope.agentId ? "New token" : "Project token",
    token_hash: hex(new Uint8Array(digest)),
    token_hint: `rr_mcp_…${token.slice(-4)}`,
    created_by: data.session.user.id,
  })
  if (error) throw new Error("The access token could not be created.")
  return token
}

export async function revokeMcpToken(client: Client, scope: TokenScope, id: string): Promise<void> {
  let update = client.from("mcp_tokens").update({ revoked_at: new Date().toISOString() })
    .eq("id", id).eq("workspace_id", scope.workspaceId)
  if (scope.agentId) update = update.or(`agent_id.is.null,agent_id.eq.${scope.agentId}`)
  const { error } = await update.is("revoked_at", null).select("id").single()
  if (error) throw new Error("The access token could not be revoked.")
}
