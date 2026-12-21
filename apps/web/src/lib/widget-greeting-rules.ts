import type { Db } from "./connect/server"
import { normalizeWidgetPagePath } from "../widget/page-path.js"

export const REMEMBER_MINUTES = [0, 5, 15, 30, 60, 240, 1440]
export const MAX_GREETING_PAGES = 20
export type GreetingRules = {
  pages: { path: string; text: string }[]
  notice: string
  privacyUrl: string
  rememberMinutes: number
}

export function parseGreetingRules(raw: unknown): GreetingRules | string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "Invalid greeting settings."
  const { pages = [], notice = "", privacyUrl = "", rememberMinutes = 30 } = raw as Partial<GreetingRules>
  if (!REMEMBER_MINUTES.includes(rememberMinutes)) return "Choose a valid dismissal time."
  if (typeof notice !== "string" || notice.length > 300) return "Keep the notice within 300 characters."
  if (typeof privacyUrl !== "string" || privacyUrl.length > 1024) return "Invalid privacy link."
  const link = privacyUrl.trim()
  if (link) {
    const error = "Use an HTTPS privacy URL or a path starting with a single slash."
    if (!/^(?:https:\/\/[a-zA-Z0-9.-]+(?:[:/?#]|$)|\/(?!\/))/.test(link) || /[\s\\\p{Cc}]/u.test(link)) return error
    try {
      const url = new URL(link, "https://widget.invalid")
      if (url.username || url.password || /^https:\/\/[^/?#]*@/.test(link)) return error
    } catch { return error }
  }
  if (!Array.isArray(pages) || pages.length > MAX_GREETING_PAGES) return "Use at most 20 page greetings."
  const rules: GreetingRules = { pages: [], notice: notice.trim(), privacyUrl: link, rememberMinutes }
  for (const page of pages) {
    const input = typeof page?.path === "string" ? page.path.trim() : ""
    const normalized = normalizeWidgetPagePath(input)
    if (!normalized || !input.startsWith("/") || /[?#]|\/\/|\/\.{1,2}(?:\/|$)|%2e/i.test(input)) return "Use a page path like /pricing without a query or fragment."
    const path = normalized.replace(/\/$/, "").replace(/\/index\.html$/, "") || "/"
    if (rules.pages.some(p => p.path === path)) return "Each page path must be unique."
    if (typeof page.text !== "string" || !page.text.trim() || page.text.length > 400) return "Enter a greeting of up to 400 characters for each page."
    rules.pages.push({ path, text: page.text.trim() })
  }
  return rules
}

export function greetingRulesOf(raw: unknown): GreetingRules {
  const parsed = parseGreetingRules(raw)
  return typeof parsed === "string" ? { pages: [], notice: "", privacyUrl: "", rememberMinutes: 30 } : parsed
}

// Separate optional column so deployments before the migration keep their Look.
export async function readGreetingRules(client: Db, widget: { id: string; workspace_id: string; agent_id: string | null }) {
  const query = client.from("chat_widgets").select("greeting_rules")
    .eq("workspace_id", widget.workspace_id).eq("id", widget.id)
  if (widget.agent_id) query.eq("agent_id", widget.agent_id)
  const { data } = await query.maybeSingle()
  return data?.greeting_rules
}
