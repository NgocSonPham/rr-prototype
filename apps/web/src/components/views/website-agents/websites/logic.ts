// Pure rules for the Website tab: what a Save sends and what it refuses.
import type { SiteRow } from "@/lib/data/website-site"
import type { WidgetPatch } from "@/lib/data/websites"
// Relative, not "@/", so the unit tests (no path alias) can load it.
import { greetingRulesOf, parseGreetingRules, type GreetingRules } from "../../../../lib/widget-greeting-rules"
import { MAX_COST_CAP } from "../../../../lib/data/website-settings"
import { PANEL_FONTS, panelStyleOf, type PanelStyle } from "../../../../lib/widget-panel-style"

export const MAX_QUESTIONS = 3

/** The look fields the owner edits. Saved to the site only on Save. */
export type LookDraft = {
  name: string
  color: string
  avatarUrl: string | null
  launcherLabel: string
  showLauncherLabel: boolean
  greetingRules: GreetingRules
  greeting: string
  /** How long the greeting bubble stays, in seconds; 0: until the visitor closes it. */
  greetingSeconds: number
  questions: string[]
  /** Links on the website that open the chat. null: the defaults, #chat and #<assistant name>. */
  chatLinks: ChatLink[] | null
  /** The chat panel's look; empty fields keep the standard look. */
  panel: PanelDraft
}

export type PanelDraft = { background: string; border: string; font: string; shadow: boolean; avatarStrokeWidth?: number; avatarStrokeColor?: string }

export type ChatLink = { hash: string; ask: string }
export const MAX_CHAT_LINKS = 5
const LINK_HASH = /^[a-z0-9][a-z0-9-]{0,39}$/

/** The anchor a name opens: "WorkOptional Consultant" → "workoptional-consultant". The loader makes the same. */
export function linkHash(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)
}

/** What visitors get when the owner never set links: the assistant's name and "chat". */
export function defaultChatLinks(assistantName: string): ChatLink[] {
  const own = linkHash(assistantName)
  return [...(own && own !== "chat" ? [{ hash: own, ask: "" }] : []), { hash: "chat", ask: "" }]
}

function savedLinks(value: SiteRow["chat_links"]): ChatLink[] | null {
  if (!Array.isArray(value)) return null
  return value.flatMap((entry) => entry && typeof entry === "object" && !Array.isArray(entry) && typeof entry.hash === "string"
    ? [{ hash: entry.hash, ask: typeof entry.ask === "string" ? entry.ask : "" }]
    : [])
}

type LookSite = Pick<SiteRow, "name" | "accent" | "avatar_url" | "launcher_label" | "greeting" | "suggested_questions" | "greeting_rules" | "greeting_seconds" | "chat_links" | "panel_style">

function panelDraft(value: SiteRow["panel_style"]): PanelDraft {
  const style = panelStyleOf(value, "settings")
  return { ...style, background: style?.background ?? "", border: style?.border ?? "", font: style?.font ?? "", shadow: style?.shadow !== false }
}

export function lookFromSite(site: LookSite): LookDraft {
  return {
    name: site.name,
    color: site.accent,
    avatarUrl: site.avatar_url,
    launcherLabel: site.launcher_label,
    showLauncherLabel: !!site.launcher_label.trim(),
    greetingRules: greetingRulesOf(site.greeting_rules),
    greeting: site.greeting,
    greetingSeconds: site.greeting_seconds,
    questions: [...site.suggested_questions],
    chatLinks: savedLinks(site.chat_links),
    panel: panelDraft(site.panel_style),
  }
}

const cleanQuestions = (questions: string[]) => questions.map((q) => q.trim()).filter(Boolean)

/** "Greeting stays" choices, in seconds (0: until the visitor closes it). */
export const GREETING_STAYS: { value: number; label: string }[] = [
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 300, label: "5 minutes" },
  { value: 1800, label: "30 minutes" },
  { value: 0, label: "Until the visitor closes it" },
]

/** The choices, with a saved value that is not one of them kept as its own row. */
export function greetingStayOptions(current: number): { value: string; label: string }[] {
  const known = GREETING_STAYS.some((stay) => stay.value === current)
  const extra = known ? [] : [{ value: current, label: current % 60 ? `${current} seconds` : `${current / 60} minutes` }]
  return [...GREETING_STAYS, ...extra].map(({ value, label }) => ({ value: String(value), label }))
}

/** The changed fields, or the reason Save is refused. An empty patch means nothing changed. */
export function lookPatch(site: LookSite, draft: LookDraft): { patch: WidgetPatch } | { error: string } {
  const patch: WidgetPatch = {}
  const name = draft.name.trim()
  if (!name) return { error: "Give your assistant a display name." }
  if (!/^#[a-f\d]{6}$/i.test(draft.color)) return { error: "Enter a six-digit color, such as #0F3D3E." }
  const questions = cleanQuestions(draft.questions)
  if (questions.length > MAX_QUESTIONS && questions.length > site.suggested_questions.length) {
    return { error: `Use at most ${MAX_QUESTIONS} suggested questions.` }
  }
  if (draft.chatLinks) {
    const hashes = draft.chatLinks.map((link) => link.hash.trim().replace(/^#/, "").toLowerCase())
    if (draft.chatLinks.length > MAX_CHAT_LINKS) return { error: `Use at most ${MAX_CHAT_LINKS} trigger IDs.` }
    const bad = hashes.find((hash) => !LINK_HASH.test(hash))
    if (bad !== undefined) return { error: bad ? `Trigger ID “#${bad}” can only use letters a–z, digits and hyphens.` : "Enter a trigger ID, such as #chat." }
    if (new Set(hashes).size < hashes.length) return { error: "Each trigger ID must be unique." }
    const links = draft.chatLinks.map((link, i) => ({ hash: hashes[i]!, ask: link.ask.trim().slice(0, 200) }))
    if (JSON.stringify(links) !== JSON.stringify(savedLinks(site.chat_links))) patch.chat_links = links
  }
  const panel = draft.panel
  const background = panel.background.trim()
  const border = panel.border.trim()
  const saved = panelStyleOf(site.panel_style, "settings")
  const font = panel.font
  if (background && !/^#[a-f\d]{6}$/i.test(background)) return { error: "Enter a six-digit background color, such as #F9F8F5." }
  if (border && !/^#[a-f\d]{6}$/i.test(border)) return { error: "Enter a six-digit border color, such as #D9D4C7." }
  if (font && font !== saved?.font && !PANEL_FONTS.includes(font)) return { error: "Choose a font from the list." }
  const { avatarStrokeWidth, avatarStrokeColor } = panel
  if (avatarStrokeWidth !== undefined && (!Number.isInteger(avatarStrokeWidth) || avatarStrokeWidth < 0 || avatarStrokeWidth > 4)) return { error: "Choose a picture stroke from 0 to 4 px." }
  if (avatarStrokeColor && !/^#[a-f\d]{6}$/i.test(avatarStrokeColor)) return { error: "Enter a six-digit stroke color." }
  const style: PanelStyle = {
    ...(background ? { background } : {}), ...(border ? { border } : {}), ...(font ? { font } : {}), ...(panel.shadow ? {} : { shadow: false as const }),
    ...(avatarStrokeWidth !== undefined ? { avatarStrokeWidth } : {}),
    ...(avatarStrokeColor ? { avatarStrokeColor } : {}),
  }
  const styleValue = Object.keys(style).length ? style : null
  if (JSON.stringify(styleValue) !== JSON.stringify(saved)) patch.panel_style = styleValue
  if (name !== site.name) patch.name = name
  if (draft.color !== site.accent) patch.accent = draft.color
  if (draft.avatarUrl !== site.avatar_url) patch.avatar_url = draft.avatarUrl
  const label = draft.showLauncherLabel ? draft.launcherLabel.trim() : ""
  if (label !== site.launcher_label.trim()) patch.launcher_label = label
  const rules = parseGreetingRules(draft.greetingRules)
  if (typeof rules === "string") return { error: rules }
  if (JSON.stringify(rules) !== JSON.stringify(greetingRulesOf(site.greeting_rules))) patch.greeting_rules = rules
  if (draft.greeting.trim() !== site.greeting) patch.greeting = draft.greeting.trim()
  if (draft.greetingSeconds !== site.greeting_seconds) patch.greeting_seconds = draft.greetingSeconds
  if (JSON.stringify(questions) !== JSON.stringify(site.suggested_questions)) patch.suggested_questions = questions
  return { patch }
}

/** Whether the Look form holds unsaved changes (an invalid edit counts as one). */
export function lookDirty(site: LookSite, draft: LookDraft): boolean {
  const result = lookPatch(site, draft)
  return "error" in result || Object.keys(result.patch).length > 0
}

/** The daily limit in USD, or the reason it is refused. */
export function parseCostCap(text: string): { value: number } | { error: string } {
  const trimmed = text.trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed) || Number(trimmed) > MAX_COST_CAP) {
    return { error: "Enter an amount in USD, for example 5 or 12.50." }
  }
  return { value: Number(trimmed) }
}

/** What "Save limit" sends: null for Unlimited, else the amount typed (or why it is refused). */
export function parseLimit(unlimited: boolean, text: string): { value: number | null } | { error: string } {
  return unlimited ? { value: null } : parseCostCap(text)
}

const money = (n: number) => `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`

/**
 * Replies today with no cost recorded: token prices are not set on the server
 * (the reply records $0), so "$0.00 used" would not be true.
 */
export function costUntracked(used: number, replies: number): boolean {
  return replies > 0 && used === 0
}

const repliesToday = (replies: number) => `${replies} ${replies === 1 ? "reply" : "replies"} today`

/** A plain sentence about today's spending against the limit (null: Unlimited). */
export function usageSentence(used: number, cap: number | null, replies = 0): string {
  if (cap === null) {
    if (costUntracked(used, replies)) return `Cost not tracked yet · ${repliesToday(replies)}. The limit is Unlimited.`
    return `You have used ${money(used)} today. The limit is Unlimited, so automatic replies don't pause.`
  }
  if (cap <= 0) return `Automatic replies are paused because the limit is ${money(0)}.`
  if (costUntracked(used, replies)) return `Cost not tracked yet · ${repliesToday(replies)}. Token prices are not set, so spending is not counted against the ${money(cap)} limit.`
  if (used >= cap) return `You have used ${money(used)} of ${money(cap)} today. Automatic replies are paused until tomorrow.`
  return `You have used ${money(used)} of ${money(cap)} today. If it runs out, automatic replies pause until tomorrow.`
}

/** The assistant's Daily limit card: the line about today, a hint, and how full the bar is (null: no bar). A null cap is Unlimited. */
export function dailyLimitSummary(used: number, cap: number | null, replies: number): { line: string; hint?: string; share: number | null } {
  if (cap === null) {
    return costUntracked(used, replies)
      ? { line: `Cost not tracked yet · ${repliesToday(replies)} · Unlimited`, share: null }
      : { line: `${money(used)} used today · Unlimited`, share: null }
  }
  if (costUntracked(used, replies)) {
    return {
      line: `Cost not tracked yet · ${repliesToday(replies)}`,
      hint: `Token prices are not set on the server yet, so spending can't be counted against the ${money(cap)} limit.`,
      share: null,
    }
  }
  if (cap <= 0) return { line: `${money(0)} limit`, hint: "Automatic replies are paused.", share: 1 }
  return {
    line: `${money(used)} of ${money(cap)} used today`,
    hint: used >= cap ? "Automatic replies are paused until tomorrow." : undefined,
    share: Math.min(1, used / cap),
  }
}
