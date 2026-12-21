// Project settings: roles, who may do what, and the small rules the screens
// share. Pure, so it is tested on its own. The server enforces the same rules
// (supabase/migrations/*_release_project_settings.sql); these only decide what
// the screen offers.

export type MemberRole = "owner" | "admin" | "member" | "viewer"

/** The roles a person can be given. "member" is shown as Editor. */
export const ASSIGNABLE_ROLES = ["owner", "member", "viewer"] as const
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]

export const ROLE_LABEL: Record<MemberRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Editor",
  viewer: "Viewer",
}

export const ROLE_HELP: Record<AssignableRole, string> = {
  owner: "Everything, including members, billing limits and deleting the project.",
  member: "Builds and publishes assistants and answers conversations.",
  viewer: "Can look at assistants and conversations, but not change them.",
}

export function isMemberRole(value: unknown): value is MemberRole {
  return value === "owner" || value === "admin" || value === "member" || value === "viewer"
}

export type Member = { userId: string; email: string; name?: string; role: MemberRole; joinedAt: string; isYou: boolean }
export type Invite = { id: string; email: string; role: AssignableRole; createdAt: string; expiresAt: string }

/** Assistants, their knowledge, tests, look and publishing, conversations and leads: everyone but a viewer. */
export const canEditContent = (role: MemberRole | null | undefined) => role === "owner" || role === "admin" || role === "member"
/** Project settings, websites (where they show, on/off, daily limit) and access tokens. */
export const canEditGeneral = (role: MemberRole | null | undefined) => role === "owner" || role === "admin"
export const canManageMembers = (role: MemberRole | null | undefined) => role === "owner"
export const canDeleteProject = (role: MemberRole | null | undefined) => role === "owner"

export const ownerCount = (members: Member[]) => members.filter((m) => m.role === "owner").length

/** Why this member's role cannot be changed or they cannot be removed by `me`, or null when it can. */
export function memberLock(member: Member, members: Member[], myRole: MemberRole | null | undefined): string | null {
  if (!canManageMembers(myRole)) return "Only an owner can change members."
  if (member.role === "owner" && ownerCount(members) <= 1) return "The only owner. Make someone else an owner first."
  return null
}

/** Leaving: allowed unless you are the only owner. */
export function leaveLock(members: Member[], me: Member | undefined): string | null {
  if (!me) return null
  if (me.role === "owner" && ownerCount(members) <= 1) {
    return members.length > 1
      ? "You are the only owner. Make someone else an owner before you leave."
      : "You are the only member. Delete the project instead."
  }
  return null
}

/** The typed confirmation matches the project name (spaces at the ends ignored, case kept). */
export function confirmMatches(typed: string, projectName: string): boolean {
  return typed.trim() !== "" && typed.trim() === projectName.trim()
}

export function validateInviteEmail(email: string): string | null {
  const clean = email.trim().toLowerCase()
  if (!clean) return "Enter an email address."
  if (clean.length > 320 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return "Enter a valid email address."
  return null
}

/** The link the owner shares. The token is in the fragment, so it never reaches a server log. */
export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/invite#${token}`
}

/** A token from the invite page's URL fragment, or null. */
export function readInviteToken(hash: string): string | null {
  const token = hash.replace(/^#/, "").trim().toLowerCase()
  return /^[0-9a-f]{64}$/.test(token) ? token : null
}

/** "in 6 days" / "today" for an invite's expiry. */
export function expiresIn(expiresAt: string, now: number): string {
  const days = (Date.parse(expiresAt) - now) / 86_400_000
  if (!Number.isFinite(days) || days <= 0) return "expired"
  if (days < 1) return "expires within a day"
  const whole = Math.round(days)
  return whole === 1 ? "expires in 1 day" : `expires in ${whole} days`
}

/** The time zones the browser knows, with the project's own kept even if unknown. */
export function timeZoneOptions(current: string | undefined, supported: readonly string[]): string[] {
  const list = supported.length ? [...supported] : ["UTC"]
  if (current && !list.includes(current)) list.unshift(current)
  return list
}

export const PROJECT_LANGUAGES = [
  { id: "en", label: "English" },
  { id: "vi", label: "Vietnamese" },
] as const
export type ProjectLanguage = (typeof PROJECT_LANGUAGES)[number]["id"]

export type GeneralForm = { name: string; website: string; timeZone: string; language: ProjectLanguage }

export function generalErrors(form: GeneralForm): Partial<Record<keyof GeneralForm, string>> {
  const errors: Partial<Record<keyof GeneralForm, string>> = {}
  const name = form.name.trim()
  if (!name) errors.name = "Enter a project name."
  else if (name.length > 80) errors.name = "Keep the name under 80 characters."
  const site = form.website.trim()
  if (site && !/^https?:\/\/[^\s/@]+\.[^\s/@]+/.test(site)) errors.website = "Start the address with https://"
  return errors
}

export function generalDirty(saved: GeneralForm, form: GeneralForm): boolean {
  return saved.name.trim() !== form.name.trim() || saved.website.trim() !== form.website.trim() || saved.timeZone !== form.timeZone || saved.language !== form.language
}
