import type { Company } from "./entry-path"

export type EntryView = {
  orgs: Company[]
  org?: Company
  project?: string
  create?: boolean
  start?: boolean
  error?: string
}

export type AppRoute =
  | { kind: "redirect"; href: string }
  | { kind: "replace"; href: string; view: EntryView }
  | { kind: "view"; view: EntryView }

export const PROJECT_SWITCH_KEY = "rr:project-switch"

/** Decides what `/app` shows from the loaded directory and the current URL. */
export function planAppRoute(input: {
  orgs: Company[]
  search: string
  hash: string
  release: boolean
  mock: boolean
}): AppRoute {
  const { orgs, search, hash, release, mock } = input
  const q = new URLSearchParams(search)
  if (mock && !release && q.get("create") === "1") return { kind: "redirect", href: "/onboarding" }
  if (!orgs.length && release) return { kind: "redirect", href: "/onboarding" }
  if (!orgs.length || (q.has("create") && !mock && !release)) {
    return { kind: "view", view: { orgs, create: true } }
  }
  if (q.get("new") === "1" && !release) {
    const eligible = orgs.filter((o) => o.canCreate)
    const active = eligible.find((o) => o.projects.some((p) => p.active))
    const target = active ?? (eligible.length === 1 ? eligible[0] : undefined)
    if (target) return { kind: "redirect", href: "/" + target.slug + "?new=1" }
    return { kind: "view", view: { orgs } }
  }
  // Asking for the company list must win over the release auto-resume and the
  // single-company shortcut.
  if (!q.has("companies")) {
    const active = orgs.find((o) => o.projects.some((p) => p.active)) ?? orgs.find((o) => o.projects.length)
    const project = active?.projects.find((p) => p.active) ?? active?.projects[0]
    if ((hash || release || q.has("resume")) && active && project) {
      const href = "/" + active.slug + "/" + project.slug + (q.has("resume") ? "" : search) + hash
      return { kind: "redirect", href }
    }
    if (orgs.length === 1) {
      return { kind: "replace", href: "/" + orgs[0].slug, view: { orgs, org: orgs[0] } }
    }
  }
  return { kind: "view", view: { orgs } }
}

/** Browsers restore pages from the back-forward cache with `event.persisted`. */
export function isBfcacheRestore(event: { persisted?: boolean }): boolean {
  return event.persisted === true
}
