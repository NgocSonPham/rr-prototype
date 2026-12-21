import { useSyncExternalStore } from "react"

/**
 * Every screen of the Website agents section. The hash names the screen
 * (`#website-agents:knowledge`). The first seven are the assistant's tabs and
 * the directory; the rest are flows that are not in the release navigation but
 * keep working by direct link.
 */
export const WEBSITE_SCREENS = [
  "agents",
  "home",
  "inbox",
  "knowledge",
  "behaviour",
  "test",
  "website",
  "versions",
  "publish",
  "settings",
  "create",
  "duplicate",
  "import",
  "sync",
  "lessons",
] as const

export type WebsiteScreen = (typeof WEBSITE_SCREENS)[number]

/**
 * Screen names before the redesign. Links, saved bookmarks, lesson sources in
 * the database and deep links such as `#website-agents:conversations:<id>` or
 * `#website-agents:sites:look` still use them, so they stay valid and resolve
 * to the new tab.
 */
export const LEGACY_SCREENS = {
  overview: "home",
  conversations: "inbox",
  brain: "knowledge",
  skills: "behaviour",
  tests: "test",
  sites: "website",
} as const satisfies Record<string, WebsiteScreen>

export type LegacyScreen = keyof typeof LEGACY_SCREENS

/** Any name a caller may navigate to: a screen or a legacy alias. */
export type WebsiteRoute = WebsiteScreen | LegacyScreen

/** Screens that are not released: their direct link opens Home instead. */
export const HIDDEN_SCREENS: Partial<Record<WebsiteScreen, WebsiteScreen>> = {
  settings: "home",
}

export type AgentTab = { route: WebsiteScreen; label: string }

export const AGENT_TABS: AgentTab[] = [
  { route: "home", label: "Home" },
  { route: "knowledge", label: "Knowledge" },
  { route: "test", label: "Test" },
  { route: "website", label: "Settings" },
]

/**
 * Screens shown under another tab: Rules and Handing off (the Behaviour screen)
 * sit with the knowledge items under Knowledge. The personality (tone,
 * language) sits in Settings › Personality (the Website screen).
 */
export const TAB_OF: Partial<Record<WebsiteScreen, WebsiteScreen>> = { behaviour: "knowledge" }

/** The tab a screen underlines, or null (Versions underlines none). */
export function activeAgentTab(screen: WebsiteScreen, tabs: readonly AgentTab[] = AGENT_TABS): WebsiteScreen | null {
  const tab = TAB_OF[screen] ?? screen
  return tabs.some((entry) => entry.route === tab) ? tab : null
}

/** The part of the hash after the screen (`#website-agents:behaviour:handoff` → "handoff"). */
export function hashSection(hash: string): string {
  return hash.replace(/^#/, "").split(":")[2] ?? ""
}

/** Old Inbox links still need the selected assistant for their redirect. */
export const AGENT_SCREENS: WebsiteScreen[] = [...AGENT_TABS.map((tab) => tab.route), "inbox", "behaviour", "versions", "publish"]

function isScreen(value: string): value is WebsiteScreen {
  return (WEBSITE_SCREENS as readonly string[]).includes(value)
}

function isLegacy(value: string): value is LegacyScreen {
  return Object.hasOwn(LEGACY_SCREENS, value)
}

/** The screen a route name opens, after legacy aliases and hidden screens. */
export function canonicalRoute(route: WebsiteRoute): WebsiteScreen {
  const screen = isLegacy(route) ? LEGACY_SCREENS[route] : route
  return HIDDEN_SCREENS[screen] ?? screen
}

export function isAgentRoute(route: WebsiteRoute) {
  const screen = canonicalRoute(route)
  return AGENT_SCREENS.includes(screen) || screen === "sync"
}

export function parseWebsiteRoute(hash: string): WebsiteScreen {
  const [section, route = ""] = hash.replace(/^#/, "").split(":")
  if (section !== "website-agents") return "agents"
  if (isLegacy(route) || isScreen(route)) return canonicalRoute(route)
  return "agents"
}

export function websiteHash(route: WebsiteRoute): string {
  const screen = canonicalRoute(route)
  return screen === "agents" ? "#website-agents" : `#website-agents:${screen}`
}

/**
 * The hash to replace an old or hidden bare link with, or null. Only the bare
 * screen is rewritten (`#website-agents:brain` → `#website-agents:knowledge`);
 * deep links with more after the screen stay as they are, because the screen
 * that reads them still parses its own suffix.
 */
export function redirectWebsiteHash(hash: string): string | null {
  const [section, route, ...rest] = hash.replace(/^#/, "").split(":")
  if (section !== "website-agents" || !route || rest.length) return null
  if (!isLegacy(route) && !isScreen(route)) return null
  const next = websiteHash(route)
  return next === `#${section}:${route}` ? null : next
}

export const NEEDS_PERSON_INBOX_HASH = "#website-agents:conversations:needs-person"

function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener)
  window.addEventListener("popstate", listener)
  return () => {
    window.removeEventListener("hashchange", listener)
    window.removeEventListener("popstate", listener)
  }
}

export function useWebsiteRoute(): WebsiteScreen {
  return useSyncExternalStore(subscribe, () => parseWebsiteRoute(window.location.hash), () => "agents")
}

export function useWebsiteHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash, () => "")
}

export function navigateWebsite(route: WebsiteRoute) {
  window.location.hash = websiteHash(route)
}
