"use client"

// Supabase Auth for the web app: email + password, Google and Facebook (PKCE),
// account linking and the Account page. Everything runs in the browser with
// supabase-js (the app is also built as a static export), so there is no
// server route and no secret here. The browser client from @supabase/ssr uses
// the PKCE flow: provider and email links come back to /auth/callback with a
// one-time ?code= that only this browser can exchange.
//
// The rules (messages, guards, redirects) live in auth-rules.ts and are unit
// tested there; this file only talks to Supabase.

import * as React from "react"
import type { Session, User, UserIdentity } from "@supabase/supabase-js"
import { getClient, IS_MOCK } from "./data/client"
import {
  authErrorMessage,
  callbackUrl,
  canUnlink,
  deleteAccountOutcome,
  isRecentSignIn,
  type OAuthProvider,
} from "./auth-rules"

export type SessionState = {
  loading: boolean
  signedIn: boolean
  id?: string
  email?: string
  user?: User
}

const toState = (session: Session | null): SessionState => ({
  loading: false,
  signedIn: !!session,
  id: session?.user.id,
  email: session?.user.email,
  user: session?.user,
})

/**
 * Tracks the current Supabase session. `loading` is true until the first
 * session read resolves; `signedIn` is false when there is no session (or the
 * client is null, e.g. mock mode). supabase-js refreshes the access token on
 * its own and reports it here (TOKEN_REFRESHED, USER_UPDATED, SIGNED_OUT).
 */
/**
 * In-tab snapshot of the last resolved client Supabase session.
 * Null during SSR and initial page hydration (so hydration matches SSR 100%),
 * then prevents transient `loading: true` flashes when navigating between
 * Company and Project views inside the same authenticated tab.
 */
let lastResolvedSession: SessionState | null = null

const DEMO_USER = {
  id: "demo",
  email: "demo@workoptional.ai",
  user_metadata: { full_name: "Sonny Pham", name: "Sonny Pham" },
  app_metadata: {},
  aud: "authenticated",
  created_at: "2026-12-01T00:00:00Z",
} as unknown as User

const DEMO_SESSION_STATE: SessionState = {
  loading: false,
  signedIn: true,
  id: "demo",
  email: "demo@workoptional.ai",
  user: DEMO_USER,
}

export function useSession(): SessionState {
  const client = getClient()
  const [state, setState] = React.useState<SessionState>(() => {
    if (IS_MOCK) return DEMO_SESSION_STATE
    if (typeof window !== "undefined" && lastResolvedSession) {
      return lastResolvedSession
    }
    return {
      loading: !IS_MOCK,
      signedIn: false,
    }
  })

  React.useEffect(() => {
    // Mock mode (no client): the initial state is already signed-out, nothing to do.
    if (!client) return
    let active = true
    const apply = (next: SessionState) => {
      lastResolvedSession = next.signedIn ? next : null
      if (active) setState(next)
    }
    void client.auth.getSession().then(({ data }) => {
      apply(toState(data.session))
    })
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      apply(toState(session))
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  return state
}

export type AuthResult = { error: string | null; code?: string }
const NOT_CONFIGURED: AuthResult = { error: "Sign-in isn't set up on this copy of the app." }
const ok: AuthResult = { error: null }
const origin = () => window.location.origin

/** Signs in with email + password. The error never says whether the email has an account. */
export async function signIn(email: string, password: string): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
  return error ? { error: authErrorMessage(error, "sign-in"), code: error.code } : ok
}

export type SignUpResult = AuthResult & { needsConfirmation: boolean }

/**
 * Creates an email + password account. With email confirmations on (production),
 * Supabase sends a confirmation link and returns no session: the person must
 * open the link before they can use the app. An address that already has an
 * account gets the same answer (Supabase hides it), so nobody learns which
 * emails are registered.
 */
export async function signUp(input: { name: string; email: string; password: string }): Promise<SignUpResult> {
  const client = getClient()
  if (!client) return { ...NOT_CONFIGURED, needsConfirmation: false }
  const { data, error } = await client.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: { emailRedirectTo: callbackUrl(origin()), data: { full_name: input.name.trim() } },
  })
  if (error) {
    // Local stacks with confirmations off say "already registered" outright; show the same screen as a new sign-up.
    if (error.code === "user_already_exists" || error.code === "email_exists") return { error: null, needsConfirmation: true }
    return { error: authErrorMessage(error, "sign-up"), code: error.code, needsConfirmation: false }
  }
  return { error: null, needsConfirmation: !data.session }
}

/** Sends the sign-up confirmation link again. Always "sent" on screen. */
export async function resendConfirmation(email: string): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: callbackUrl(origin()) } })
  return error ? { error: authErrorMessage(error, "resend") || null, code: error.code } : ok
}

/** Continue with Google / Facebook: leaves for the provider and comes back to /auth/callback. */
export async function signInWithProvider(provider: OAuthProvider, next?: string | null): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.signInWithOAuth({ provider, options: providerOptions(provider, next) })
  return error ? { error: authErrorMessage(error, "oauth"), code: error.code } : ok
}

export function providerOptions(provider: OAuthProvider, next?: string | null) {
  return {
    redirectTo: callbackUrl(origin(), next),
    // Facebook only shares the email address with the `email` permission.
    ...(provider === "facebook" ? { scopes: "email" } : {}),
    // Let people with several Google accounts pick one instead of silently reusing the last.
    ...(provider === "google" ? { queryParams: { prompt: "select_account" } } : {}),
  }
}

/** "Forgot password": always ends on the same "check your email" screen. */
export async function sendPasswordReset(email: string): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: callbackUrl(origin(), "/reset-password") })
  return error ? { error: authErrorMessage(error, "forgot") || null, code: error.code } : ok
}

/** Sets a new password for the signed-in person (reset link, or Account → Password). */
export async function updatePassword(password: string): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.updateUser({ password })
  return error ? { error: authErrorMessage(error, "reset"), code: error.code } : ok
}

/** Signs out this browser, or every device ("global" revokes every refresh token of the account). */
export const DEMO_ONBOARDED_KEY = "rr:demo:onboarded"

export function isDemoOnboarded(): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.localStorage.getItem(DEMO_ONBOARDED_KEY) === "1"
  } catch {
    return false
  }
}

export function markDemoOnboarded(): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(DEMO_ONBOARDED_KEY, "1")
  } catch {
    /* ignore storage errors */
  }
}

export async function signOut(scope: "local" | "global" = "local"): Promise<void> {
  if (IS_MOCK) {
    try {
      localStorage.removeItem(DEMO_ONBOARDED_KEY)
      localStorage.removeItem("rr:demo:brand:demo")
      localStorage.removeItem("rr:demo:brand:workoptional-ai")
      for (const key of ["project", "connections", "trend-played", "proposal"]) sessionStorage.removeItem("rr:demo:" + key)
    } finally {
      window.location.replace("/onboarding")
    }
    return
  }
  const client = getClient()
  if (!client) return
  await client.auth.signOut({ scope })
}

// --- Account: identities --------------------------------------------------------------------

export async function listIdentities(): Promise<UserIdentity[]> {
  const client = getClient()
  if (!client) return []
  const { data, error } = await client.auth.getUserIdentities()
  return error || !data ? [] : data.identities
}

/** Connects Google / Facebook to the signed-in account (manual linking). Leaves for the provider. */
export async function linkProvider(provider: OAuthProvider): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.linkIdentity({ provider, options: providerOptions(provider, "/#account") })
  return error ? { error: authErrorMessage(error, "link"), code: error.code } : ok
}

/** Removes a sign-in method. Refused here (and by Supabase) when it is the last one. */
export async function unlinkProvider(identity: UserIdentity, all: UserIdentity[]): Promise<AuthResult> {
  if (!canUnlink(all)) return { error: authErrorMessage({ code: "single_identity_not_deletable" }, "unlink"), code: "single_identity_not_deletable" }
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.unlinkIdentity(identity)
  if (error) return { error: authErrorMessage(error, "unlink"), code: error.code }
  // The access token still lists the old provider until it is refreshed.
  await client.auth.refreshSession()
  return ok
}

// --- Account: "confirm it's you" -------------------------------------------------------------

/** Did this session sign in within the last 10 minutes? Asked before unlink, password, email change and delete. */
export async function hasRecentSignIn(): Promise<boolean> {
  const client = getClient()
  if (!client) return false
  const { data } = await client.auth.getSession()
  return isRecentSignIn(data.session?.access_token)
}

export async function reauthWithPassword(email: string, password: string): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.signInWithPassword({ email, password })
  return error ? { error: authErrorMessage(error, "reauth"), code: error.code } : ok
}

/** Emails a one-time sign-in link to the account's own address (never creates a user); it comes back to Account. */
export async function sendReauthLink(email: string): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: callbackUrl(origin(), "/#account") } })
  return error ? { error: authErrorMessage(error, "reauth"), code: error.code } : ok
}

// --- Account: profile ------------------------------------------------------------------------

export async function updateProfile(patch: { full_name?: string; avatar_url?: string | null }): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.updateUser({ data: patch })
  return error ? { error: authErrorMessage(error, "profile"), code: error.code } : ok
}

const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024

/** Uploads a profile photo to avatars/<user id>/ and saves its public URL on the profile. */
export async function uploadAvatar(userId: string, file: File): Promise<AuthResult> {
  if (!AVATAR_TYPES.includes(file.type)) return { error: "Use a PNG, JPG, WebP or GIF image." }
  if (file.size > AVATAR_MAX_BYTES) return { error: "Use an image smaller than 2 MB." }
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const ext = file.type.split("/")[1]
  const path = `${userId}/avatar-${Date.now()}.${ext}`
  const up = await client.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: false })
  if (up.error) return { error: "The photo couldn't be uploaded. Try again." }
  const url = client.storage.from("avatars").getPublicUrl(path).data.publicUrl
  const saved = await updateProfile({ avatar_url: url })
  if (saved.error) return saved
  await removeOldAvatars(userId, path)
  return ok
}

async function removeOldAvatars(userId: string, keep?: string) {
  const client = getClient()
  if (!client) return
  const { data } = await client.storage.from("avatars").list(userId)
  const old = (data ?? []).map((o) => `${userId}/${o.name}`).filter((p) => p !== keep)
  if (old.length) await client.storage.from("avatars").remove(old)
}

/** Changes the sign-in email. Supabase emails both the old and the new address; both links must be opened. */
export async function changeEmail(email: string): Promise<AuthResult> {
  const client = getClient()
  if (!client) return NOT_CONFIGURED
  const { error } = await client.auth.updateUser({ email: email.trim() }, { emailRedirectTo: callbackUrl(origin(), "/#account") })
  return error ? { error: authErrorMessage(error, "email-change"), code: error.code } : ok
}

export type DeleteResult = { deleted: true } | { deleted: false; soleOwnerOf: string[]; error?: string }

/** Projects the person is the only owner of (they can't delete their account until those have another owner). */
export async function soleOwnedProjects(): Promise<string[] | null> {
  const client = getClient()
  if (!client) return null
  const { data, error } = await client.rpc("delete_my_account", { p_check_only: true })
  if (error) return null
  const outcome = deleteAccountOutcome(data)
  return outcome.deleted ? [] : outcome.soleOwnerOf
}

/** Deletes the signed-in account (delete_my_account): refused while they are a project's only owner. */
export async function deleteAccount(userId: string): Promise<DeleteResult> {
  const client = getClient()
  if (!client) return { deleted: false, soleOwnerOf: [], error: NOT_CONFIGURED.error! }
  const blocking = await soleOwnedProjects()
  if (blocking === null) return { deleted: false, soleOwnerOf: [], error: "Your account couldn't be deleted. Try again." }
  if (blocking.length) return { deleted: false, soleOwnerOf: blocking }
  // Storage refuses SQL deletes, so the photos go through the Storage API first.
  await removeOldAvatars(userId).catch(() => undefined)
  const { data, error } = await client.rpc("delete_my_account")
  if (error) return { deleted: false, soleOwnerOf: [], error: "Your account couldn't be deleted. Try again." }
  const outcome = deleteAccountOutcome(data)
  // The user is gone on the server; drop this browser's session too.
  if (outcome.deleted) await client.auth.signOut({ scope: "local" })
  return outcome
}
