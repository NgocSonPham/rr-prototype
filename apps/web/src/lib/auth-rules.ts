// Auth rules: pure functions (no React, no Supabase client) so they are unit
// tested on their own. lib/auth.ts and the auth screens call these.
//
// Security notes (see docs/release/auth-setup.md for sources):
// - Errors on sign-in and "forgot password" never say whether an email exists.
// - Redirects after sign-in only go to an internal path (safeNext).
// - The callback URL is cleaned (no code / token / error left in the address bar).

import { IS_RELEASE } from "./release"
import { safeNext } from "./onboarding/state"

export { safeNext }

// --- passwords -------------------------------------------------------------------------

export const PASSWORD_MIN = 10
/** bcrypt (Supabase Auth) reads only the first 72 bytes. */
export const PASSWORD_MAX_BYTES = 72

export type PasswordProblem = "short" | "long" | "email" | "common"

const COMMON = new Set([
  "password12", "password123", "password1234", "1234567890", "12345678910", "qwertyuiop",
  "iloveyou12", "letmein123", "welcome123", "abc1234567", "0123456789", "1q2w3e4r5t",
  "qwerty1234", "passw0rd12", "admin12345", "1111111111", "aaaaaaaaaa",
])

/** What is wrong with a new password (empty = fine). The server also checks length and, when on, leaked passwords. */
export function passwordProblems(password: string, email?: string | null): PasswordProblem[] {
  const out: PasswordProblem[] = []
  if (password.length < PASSWORD_MIN) out.push("short")
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) out.push("long")
  const lower = password.toLowerCase()
  if (email && lower.length > 0) {
    const local = email.toLowerCase().split("@")[0] ?? ""
    if (lower === email.toLowerCase() || (local.length >= 4 && lower.includes(local))) out.push("email")
  }
  if (COMMON.has(lower) || /^(.)\1+$/.test(password)) out.push("common")
  return out
}

export const PASSWORD_PROBLEM_TEXT: Record<PasswordProblem, string> = {
  short: `Use at least ${PASSWORD_MIN} characters.`,
  long: "Use at most 72 characters.",
  email: "Don't use your email address in the password.",
  common: "This password is too easy to guess.",
}

// --- errors ----------------------------------------------------------------------------

/** The bits of a Supabase AuthError the screens look at. */
export type AuthErrorLike = { code?: string | null; message?: string; status?: number; reasons?: string[] } | null | undefined

export type AuthContext =
  | "sign-in"
  | "sign-up"
  | "forgot"
  | "reset"
  | "resend"
  | "oauth"
  | "link"
  | "unlink"
  | "reauth"
  | "email-change"
  | "profile"

export const GENERIC_SIGN_IN = "That email and password don't match an account. Check them and try again."
export const GENERIC_TRY_AGAIN = "Something went wrong. Please try again."
export const RATE_LIMITED = "Too many attempts. Wait a minute, then try again."

/**
 * A Supabase AuthError → one plain sentence for the screen. Never echoes the
 * server message (it can name the email or internal details) and never says
 * whether an email has an account on sign-in or forgot password.
 */
export function authErrorMessage(error: AuthErrorLike, context: AuthContext): string {
  if (!error) return ""
  const code = error.code ?? ""
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || error.status === 429) return RATE_LIMITED
  if (code === "weak_password" || code === "same_password") {
    if (code === "same_password") return "Choose a password you haven't used for this account."
    if (error.reasons?.includes("pwned")) return "This password has appeared in a data breach. Choose a different one."
    return `Use at least ${PASSWORD_MIN} characters.`
  }
  switch (context) {
    case "sign-in":
      // email_not_confirmed only comes back after the password matched, so it reveals nothing to a stranger.
      if (code === "email_not_confirmed") return "Confirm your email first. We can send the link again."
      return GENERIC_SIGN_IN
    case "forgot":
    case "resend":
      // The screen says "if an account exists…" whatever happened, so no message here.
      return ""
    case "sign-up":
      if (code === "signup_disabled" || code === "email_provider_disabled") return "New accounts are closed right now."
      if (code === "email_address_invalid" || code === "validation_failed") return "Enter a valid email address."
      return GENERIC_TRY_AGAIN
    case "reset":
      if (code === "session_not_found" || code === "session_expired") return "This reset link has expired. Ask for a new one."
      if (code === "reauthentication_needed" || code === "reauth_nonce_missing") return "For your security, confirm it's you first."
      return GENERIC_TRY_AGAIN
    case "link":
      if (code === "identity_already_exists") return "That account is already connected to another sign-in. Sign in with it and remove it there first."
      if (code === "manual_linking_disabled") return "Connecting more sign-in methods is turned off."
      if (code === "provider_disabled") return "This sign-in method isn't available yet."
      return GENERIC_TRY_AGAIN
    case "unlink":
      if (code === "single_identity_not_deletable") return "This is your only way to sign in, so it can't be removed."
      if (code === "email_conflict_identity_not_deletable") return "This method can't be removed because its email is in use on another account."
      if (code === "identity_not_found") return "This sign-in method was already removed."
      if (code === "manual_linking_disabled") return "Removing sign-in methods is turned off."
      return GENERIC_TRY_AGAIN
    case "reauth":
      if (code === "otp_expired") return "That code has expired or is wrong. Send a new one."
      return "That didn't match. Try again."
    case "email-change":
      if (code === "email_exists" || code === "user_already_exists") return "We couldn't use that email. Try a different one."
      if (code === "email_address_invalid" || code === "validation_failed") return "Enter a valid email address."
      if (code === "reauthentication_needed") return "For your security, confirm it's you first."
      return GENERIC_TRY_AGAIN
    case "oauth":
      if (code === "provider_disabled") return "This sign-in method isn't available yet."
      return GENERIC_TRY_AGAIN
    case "profile":
      return GENERIC_TRY_AGAIN
  }
}

// --- the OAuth / email-link callback ---------------------------------------------------

export type CallbackParams = {
  code: string | null
  error: string | null
  errorCode: string | null
  errorDescription: string | null
  next: string
}

/** Reads /auth/callback?code=…&next=… and the error Supabase puts in the query or the #fragment. */
export function parseCallback(href: string): CallbackParams {
  const url = new URL(href)
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""))
  const get = (k: string) => url.searchParams.get(k) ?? hash.get(k)
  return {
    code: url.searchParams.get("code"),
    error: get("error"),
    errorCode: get("error_code"),
    errorDescription: get("error_description"),
    next: safeNext(url.searchParams.get("next")),
  }
}

export type CallbackProblem = {
  title: string
  body: string
  /** The main way out. */
  action: { label: string; href: string }
}

/** A callback error → what the "Signing you in" screen shows instead. */
export function callbackProblem(p: Pick<CallbackParams, "error" | "errorCode" | "errorDescription">, linking = false): CallbackProblem {
  const code = p.errorCode ?? ""
  const description = (p.errorDescription ?? "").toLowerCase()
  const back = linking ? { label: "Back to Account", href: "/#account" } : { label: "Back to sign in", href: "/sign-in" }
  if (code === "identity_already_exists")
    return { title: "Already connected elsewhere", body: "That account is already used to sign in to a different WorkOptional account. Sign in with it and remove it there first.", action: back }
  if (code === "provider_email_needs_verification")
    return { title: "Verify your email first", body: "The provider says your email isn't verified yet. Verify it with them (or use the link we emailed you), then try again.", action: back }
  if (IS_RELEASE && description.includes("error getting user email"))
    return { title: "Email required", body: "Sign in with your email address and password.", action: back }
  if (description.includes("error getting user email"))
    return { title: "No email from Facebook", body: "Facebook didn't share an email address. Allow email access when Facebook asks, or sign up with email instead.", action: back }
  if (code === "otp_expired" || code === "flow_state_expired" || code === "flow_state_not_found" || description.includes("expired"))
    return { title: "This link has expired", body: "Links work once and only for a short time. Ask for a new one.", action: back }
  if (p.error === "access_denied" && (code === "" || description.includes("denied") || description.includes("cancel")))
    return { title: "Sign-in was cancelled", body: "Nothing was changed. You can try again or use another way to sign in.", action: back }
  if (code === "signup_disabled")
    return { title: "New accounts are closed", body: "Sign in with an account you already have.", action: back }
  if (code === "user_banned")
    return { title: "We couldn't sign you in", body: "This account can't sign in right now. Contact support if you think this is a mistake.", action: back }
  return { title: "We couldn't sign you in", body: "Something went wrong on the way back. Please try again.", action: back }
}

/** The PKCE code verifier is kept in the browser that started the flow; another browser can't finish it. */
export function missingVerifierProblem(): CallbackProblem {
  return {
    title: "Open the link in the same browser",
    body: "For your security, a sign-in link only works in the browser where you asked for it. If you were confirming your email, it is confirmed: sign in to continue.",
    action: { label: "Go to sign in", href: "/sign-in" },
  }
}

/** Where the callback sends people back to after a provider or an email link. */
export function callbackUrl(origin: string, next?: string | null): string {
  const target = safeNext(next)
  return target === "/" ? `${origin}/auth/callback` : `${origin}/auth/callback?next=${encodeURIComponent(target)}`
}

// --- sign-in methods (identities) --------------------------------------------------------

export const PROVIDERS = ["email", "google", "facebook"] as const
export type Provider = (typeof PROVIDERS)[number]
export type OAuthProvider = Exclude<Provider, "email">

export const PROVIDER_LABEL: Record<Provider, string> = {
  email: "Email and password",
  google: "Google",
  facebook: "Facebook",
}

/**
 * The social sign-in buttons offered. Facebook is hidden until its Meta app is
 * set up: NEXT_PUBLIC_FACEBOOK_LOGIN=1 shows it again (the code stays).
 */
export function readOAuthProviders(facebook: string | undefined): OAuthProvider[] {
  return facebook?.trim() === "1" ? ["google", "facebook"] : ["google"]
}
export const OAUTH_PROVIDERS: readonly OAuthProvider[] = readOAuthProviders(process.env.NEXT_PUBLIC_FACEBOOK_LOGIN)

/** The part of a Supabase UserIdentity the Account page uses. */
export type IdentityLike = {
  identity_id: string
  provider: string
  identity_data?: { email?: unknown; [key: string]: unknown }
  created_at?: string
  last_sign_in_at?: string
}

export type SignInMethod = {
  provider: Provider
  label: string
  connected: boolean
  email: string | null
  identity: IdentityLike | null
  /** Can this one be removed now? Only when another method stays. */
  canRemove: boolean
}

/** The three rows of "Sign-in methods", in a fixed order. */
export function signInMethods(identities: IdentityLike[], offered: readonly OAuthProvider[] = OAUTH_PROVIDERS): SignInMethod[] {
  const known = identities.filter((i) => (PROVIDERS as readonly string[]).includes(i.provider))
  const removable = canUnlink(identities)
  // A hidden provider still shows for an account that already uses it, so it can be removed.
  const shown = PROVIDERS.filter((p) => p === "email" || offered.includes(p) || known.some((i) => i.provider === p))
  return shown.map((provider) => {
    const identity = known.find((i) => i.provider === provider) ?? null
    const email = typeof identity?.identity_data?.email === "string" ? identity.identity_data.email : null
    return { provider, label: PROVIDER_LABEL[provider], connected: !!identity, email, identity, canRemove: !!identity && removable }
  })
}

/** The "last method" guard: Supabase refuses to unlink the only identity, and so does the UI. */
export function canUnlink(identities: IdentityLike[]): boolean {
  return identities.length >= 2
}

/** A password is set when the account has an email identity (Supabase adds it on sign-up or when a password is set). */
export function hasPassword(identities: IdentityLike[]): boolean {
  return identities.some((i) => i.provider === "email")
}

// --- recent sign-in (before unlink / password change / email change / delete) ------------

/** How long a sign-in counts as "recent" for sensitive changes. */
export const RECENT_SIGN_IN_MS = 10 * 60 * 1000

/** Reads the `amr` claim (methods and Unix timestamps of the sign-ins behind this session) from an access token. */
export function lastSignInAt(accessToken: string | null | undefined): number | null {
  if (!accessToken) return null
  const part = accessToken.split(".")[1]
  if (!part) return null
  try {
    const json = JSON.parse(base64UrlDecode(part)) as { amr?: { method?: string; timestamp?: number }[] }
    const times = (json.amr ?? []).map((a) => a.timestamp).filter((t): t is number => typeof t === "number")
    return times.length ? Math.max(...times) * 1000 : null
  } catch {
    return null
  }
}

export function isRecentSignIn(accessToken: string | null | undefined, now = Date.now(), windowMs = RECENT_SIGN_IN_MS): boolean {
  const at = lastSignInAt(accessToken)
  return at !== null && now - at <= windowMs && at <= now + 60_000
}

function base64UrlDecode(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")
  if (typeof atob === "function") {
    const bin = atob(b64)
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  }
  return Buffer.from(b64, "base64").toString("utf8")
}

// --- small helpers -----------------------------------------------------------------------

/** Seconds left before "Resend" is allowed again. */
export const RESEND_COOLDOWN_S = 60
export function cooldownLeft(lastSentAt: number | null, now = Date.now(), seconds = RESEND_COOLDOWN_S): number {
  if (lastSentAt === null) return 0
  return Math.max(0, Math.ceil((lastSentAt + seconds * 1000 - now) / 1000))
}

/** "sonny@example.com" → "so•••@example.com" for "We sent a link to …". */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@")
  if (!local || !domain) return email
  return `${local.slice(0, Math.min(2, local.length))}•••@${domain}`
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

/** The text a person types to confirm "Delete account". */
export const DELETE_CONFIRM_WORD = "DELETE"

/** delete_my_account() reply → what the Account page shows. */
export function deleteAccountOutcome(raw: unknown): { deleted: true } | { deleted: false; soleOwnerOf: string[] } {
  const r = (raw && typeof raw === "object" ? raw : {}) as { deleted?: unknown; sole_owner_of?: unknown }
  if (r.deleted === true) return { deleted: true }
  const list = Array.isArray(r.sole_owner_of) ? r.sole_owner_of.filter((x): x is string => typeof x === "string") : []
  return { deleted: false, soleOwnerOf: list }
}

/** Initials for an avatar without a photo. */
export function initialsOf(name: string | null | undefined, email?: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean)
  if (words.length) return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")
  return (email?.[0] ?? "?").toUpperCase()
}
