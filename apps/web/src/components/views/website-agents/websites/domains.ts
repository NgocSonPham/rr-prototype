// Allowed-domain rules for the one website (#193, B38).
//
// The General tab accepts exact domains (`landing.workoptional.ai`) and narrow
// wildcards where the `*` sits inside a label (`workoptional-*-team.vercel.app`).
// A bare `*` label over a shared host (`*.vercel.app`) would match every
// customer's Vercel site, so it is refused with a message that says why.

/** Shared hosts where a whole-label `*` would match other people's sites. */
export const SHARED_WILDCARD_HOSTS = [
  "vercel.app",
  "netlify.app",
  "github.io",
  "pages.dev",
  "onrender.com",
  "fly.dev",
  "herokuapp.com",
  "web.app",
  "firebaseapp.com",
] as const

export type DomainCheck = { ok: true; domain: string } | { ok: false; message: string }

// One DNS label: letters, digits, `-`, and at most effectively one `*` inside.
const LABEL = /^[a-z0-9*](?:[a-z0-9*-]*[a-z0-9])?$/

/** Trim, lowercase and drop a trailing dot. */
export function normalizeAllowedDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.$/, "")
}

/** Check one allowed-domain entry; returns the clean domain or a human message. */
export function validateAllowedDomain(raw: string): DomainCheck {
  const domain = normalizeAllowedDomain(raw)
  if (!domain) return { ok: false, message: "Enter a domain, for example landing.workoptional.ai." }
  if (domain.includes("://") || /[/?#@\s]/.test(domain)) {
    return { ok: false, message: "Enter the domain only, without https:// or a path." }
  }

  const labels = domain.split(".")
  if (labels.length < 2 || labels.some((l) => l.length === 0)) {
    return { ok: false, message: "Enter a full domain, like landing.workoptional.ai." }
  }
  if (labels.filter((l) => l.includes("*")).length > 1) {
    return { ok: false, message: "Use one * at most." }
  }
  if (labels.some((l) => !LABEL.test(l))) {
    return { ok: false, message: "Use letters, numbers, - and * only." }
  }

  const shared = labels[0] === "*" ? labels.slice(1).join(".") : ""
  if ((SHARED_WILDCARD_HOSTS as readonly string[]).includes(shared)) {
    return {
      ok: false,
      message: `Use your exact address instead of *.${shared} — that wildcard would match every ${shared} site.`,
    }
  }

  return { ok: true, domain }
}