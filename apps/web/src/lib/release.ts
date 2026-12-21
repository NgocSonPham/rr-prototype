// The release flag: one switch that decides what the app shell shows.
//
// NEXT_PUBLIC_RELEASE_SCOPE=website-agents (the default) is the release: the
// shell shows Website assistants, Conversations, Leads, Project settings, the
// project switcher, Account and Sign out, and nothing else. NEXT_PUBLIC_RELEASE_SCOPE=all turns
// every feature back on (demo and development). Hidden features keep their
// code; their links redirect to Website assistants.
//
// Pure (no React) so the rules are unit-tested on their own.

import type { View } from "./store"

export type ReleaseScope = "website-agents" | "all"

const OFF = new Set(["all", "off", "0", "false", "full"])

/** Anything but an explicit "all" (or off/0/false) is the release. */
export function readReleaseScope(raw: string | undefined): ReleaseScope {
  return raw !== undefined && OFF.has(raw.trim().toLowerCase()) ? "all" : "website-agents"
}

export const RELEASE_SCOPE: ReleaseScope = readReleaseScope(process.env.NEXT_PUBLIC_RELEASE_SCOPE)
export const IS_RELEASE = RELEASE_SCOPE === "website-agents"

/**
 * Views that are not in the release. A deny list, so a view added later (for
 * example Account) is visible unless it is listed here.
 */
export const HIDDEN_VIEWS: readonly View[] = [
  "home",
  "workspace",
  "chats",
  "campaigns",
  "campaign",
  "inbox",
  "schedule",
  "agents",
  "workflows",
  "connections",
  "overview",
  "assets",
  "attached-assets",
  "company-assets",
  "brand",
  "knowledge",
  "widget",
  "browser",
]

/** Where the app opens, and where a hidden view's link lands. */
export function landingView(scope: ReleaseScope = RELEASE_SCOPE): View {
  return scope === "website-agents" ? "website-agents" : "home"
}

export function isViewVisible(view: View, scope: ReleaseScope = RELEASE_SCOPE): boolean {
  return scope === "all" || !HIDDEN_VIEWS.includes(view)
}

/** The view to show for a requested one: itself, or Website assistants when it is hidden. */
export function releaseView(view: View, scope: ReleaseScope = RELEASE_SCOPE): View {
  return isViewVisible(view, scope) ? view : landingView(scope)
}

/**
 * A URL hash that names a hidden view (`#campaign:plan`, `#inbox`) → the hash
 * to replace it with, or null when it may stay. An empty hash stays: the app
 * opens on its landing view.
 */
export function redirectHiddenHash(hash: string, views: readonly string[], scope: ReleaseScope = RELEASE_SCOPE): string | null {
  const name = hash.replace(/^#/, "").split(":")[0]
  if (!name || !views.includes(name)) return null
  return isViewVisible(name as View, scope) ? null : `#${landingView(scope)}`
}

/** The right-side tool rail (activity, tasks, budget, event log) serves the crew: not in the release. */
export function showsCrewTools(scope: ReleaseScope = RELEASE_SCOPE): boolean {
  return scope === "all"
}

/**
 * Account (profile, sign-in methods) is built by the auth package. This is the
 * one place its link lives: change it here when that screen lands.
 */
export const ACCOUNT_HREF = "#account"

/** Project settings tabs (`#project-settings:members`). AI tools (MCP) is in the release. */
export const PROJECT_SETTINGS_TABS = ["general", "members", "usage", "ai-tools", "danger"] as const
export type ProjectSettingsTab = (typeof PROJECT_SETTINGS_TABS)[number]

/**
 * The Project settings tabs shown. The release has no Members (inviting
 * people) or Usage & limits tab: each assistant shows its own daily limit.
 */
export function settingsTabs(scope: ReleaseScope = RELEASE_SCOPE): readonly ProjectSettingsTab[] {
  return scope === "all" ? PROJECT_SETTINGS_TABS : PROJECT_SETTINGS_TABS.filter((tab) => tab !== "members" && tab !== "usage")
}

/** The project's Website field (General). Not in the release: creating an assistant asks for its site. */
export function showsProjectWebsite(scope: ReleaseScope = RELEASE_SCOPE): boolean {
  return scope === "all"
}

/** The tab in the hash, or General when it is unknown or hidden. */
export function parseSettingsTab(hash: string, scope: ReleaseScope = RELEASE_SCOPE): ProjectSettingsTab {
  const [view, tab] = hash.replace(/^#/, "").split(":")
  return view === "project-settings" && (settingsTabs(scope) as readonly string[]).includes(tab ?? "") ? (tab as ProjectSettingsTab) : "general"
}

export function settingsHash(tab: ProjectSettingsTab): string {
  return tab === "general" ? "#project-settings" : `#project-settings:${tab}`
}
