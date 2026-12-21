import { safeNext } from "./onboarding/state"

export function afterLogin(next?: string | null): string {
  const [base, fragment] = (next ?? "").split("#")
  const route = safeNext(base)
  const value =
    route !== "/" || base === "/"
      ? route + (fragment && /^[a-z0-9:_-]+$/i.test(fragment) ? "#" + fragment : "")
      : "/"
  if (value === "/" || /^\/(login|sign-in|sign-up|auth|api)(?:[/?#]|$)/.test(value) || value.includes(".."))
    return "/app"
  return value.startsWith("/#") ? "/app" + value.slice(1) : value
}

export function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 54)
    .replace(/^-|-$/g, "")
}

export function validOrg(slug: string) {
  return (
    slug.length >= 2 &&
    slug.length <= 54 &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) &&
    !/^(org-|(?:api|app|auth|login|sign-in|sign-up|forgot-password|reset-password|add-email|check-email|invite|onboarding|preview|connect|oauth|book|brand-kit|website-assistants|mock|dist|preview-onboarding|admin|settings)$)/.test(
      slug,
    )
  )
}

export type EntryProject = { id: string; slug: string; name: string; role: string; active: boolean }
export type Company = {
  id: string
  name: string
  slug: string
  canCreate: boolean
  projects: EntryProject[]
  logoUrl?: string | null
  color?: string | null
}

export function matchPath(orgs: Company[], path: string) {
  const [company, project, ...rest] = path.split("/").filter(Boolean)
  const org = orgs.find((o) => o.slug === company)
  if (!org || rest.length) return null
  if (!project) return { org }
  const item = org.projects.find((p) => p.slug === project)
  return item ? { org, project: item } : null
}
