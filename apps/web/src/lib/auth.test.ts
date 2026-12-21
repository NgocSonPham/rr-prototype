// lib/auth.ts against a mocked Supabase client: which Supabase call each
// action makes (PKCE redirects, scopes, linking) and what the screen gets back.

import { beforeEach, describe, expect, it, vi } from "vitest"
import type { UserIdentity } from "@supabase/supabase-js"
import { getClient } from "./data/client"
import {
  deleteAccount,
  linkProvider,
  resendConfirmation,
  sendPasswordReset,
  signIn,
  signInWithProvider,
  signOut,
  signUp,
  unlinkProvider,
} from "./auth"
import { GENERIC_SIGN_IN } from "./auth-rules"

vi.mock("./data/client", () => ({ getClient: vi.fn(), IS_MOCK: false }))

const ORIGIN = "https://app.test"
vi.stubGlobal("window", { location: { origin: ORIGIN } })

type Fn = ReturnType<typeof vi.fn>
function mockClient(auth: Record<string, Fn>, rpc?: Fn, storage?: Record<string, Fn>) {
  const client = { auth, rpc: rpc ?? vi.fn(), storage: { from: () => storage ?? { list: vi.fn(async () => ({ data: [] })), remove: vi.fn() } } }
  vi.mocked(getClient).mockReturnValue(client as unknown as ReturnType<typeof getClient>)
  return client
}
const identity = (provider: string): UserIdentity => ({ id: provider, identity_id: `${provider}-id`, user_id: "u1", provider, identity_data: {} })

beforeEach(() => vi.mocked(getClient).mockReset())

describe("sign in and sign up", () => {
  it("hides why a password sign-in failed", async () => {
    mockClient({ signInWithPassword: vi.fn(async () => ({ error: { code: "invalid_credentials", message: "Invalid login credentials" } })) })
    expect(await signIn("a@x.com", "wrong-password")).toEqual({ error: GENERIC_SIGN_IN, code: "invalid_credentials" })
  })

  it("signs up with a PKCE email link back to /auth/callback and asks to confirm", async () => {
    const signUpFn = vi.fn(async () => ({ data: { session: null, user: { id: "u1" } }, error: null }))
    mockClient({ signUp: signUpFn })
    expect(await signUp({ name: " Sonny ", email: " a@x.com ", password: "long enough pass" })).toEqual({ error: null, needsConfirmation: true })
    expect(signUpFn).toHaveBeenCalledWith({
      email: "a@x.com",
      password: "long enough pass",
      options: { emailRedirectTo: `${ORIGIN}/auth/callback`, data: { full_name: "Sonny" } },
    })
  })

  it("answers an already-registered email exactly like a new one", async () => {
    mockClient({ signUp: vi.fn(async () => ({ data: { session: null, user: null }, error: { code: "user_already_exists", message: "User already registered" } })) })
    expect(await signUp({ name: "", email: "a@x.com", password: "long enough pass" })).toEqual({ error: null, needsConfirmation: true })
  })

  it("resends the confirmation and forgot-password links silently", async () => {
    const resend = vi.fn(async () => ({ error: { code: "user_not_found" } }))
    const reset = vi.fn(async () => ({ error: null }))
    mockClient({ resend, resetPasswordForEmail: reset })
    expect(await resendConfirmation("a@x.com")).toEqual({ error: null, code: "user_not_found" })
    expect(await sendPasswordReset("a@x.com")).toEqual({ error: null })
    expect(reset).toHaveBeenCalledWith("a@x.com", { redirectTo: `${ORIGIN}/auth/callback?next=%2Freset-password` })
  })
})

describe("Google and Facebook", () => {
  it("asks Facebook for the email permission and Google for an account picker", async () => {
    const oauth = vi.fn(async () => ({ data: {}, error: null }))
    mockClient({ signInWithOAuth: oauth })
    await signInWithProvider("facebook")
    await signInWithProvider("google", "/#website-agents")
    expect(oauth).toHaveBeenNthCalledWith(1, { provider: "facebook", options: { redirectTo: `${ORIGIN}/auth/callback`, scopes: "email" } })
    expect(oauth).toHaveBeenNthCalledWith(2, {
      provider: "google",
      options: { redirectTo: `${ORIGIN}/auth/callback?next=%2F%23website-agents`, queryParams: { prompt: "select_account" } },
    })
  })

  it("never redirects to another site after sign-in", async () => {
    const oauth = vi.fn(async () => ({ data: {}, error: null }))
    mockClient({ signInWithOAuth: oauth })
    await signInWithProvider("google", "https://evil.test/steal")
    expect(oauth).toHaveBeenCalledWith({ provider: "google", options: expect.objectContaining({ redirectTo: `${ORIGIN}/auth/callback` }) })
  })

  it("links a provider manually and comes back to Account", async () => {
    const link = vi.fn(async () => ({ data: { url: "https://provider" }, error: null }))
    mockClient({ linkIdentity: link })
    expect(await linkProvider("google")).toEqual({ error: null })
    expect(link).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: `${ORIGIN}/auth/callback?next=%2F%23account`, queryParams: { prompt: "select_account" } } })
  })

  it("explains when manual linking is off", async () => {
    mockClient({ linkIdentity: vi.fn(async () => ({ data: {}, error: { code: "manual_linking_disabled" } })) })
    expect((await linkProvider("facebook")).error).toMatch(/turned off/)
  })
})

describe("unlink guard", () => {
  it("refuses to remove the last sign-in method without calling Supabase", async () => {
    const unlink = vi.fn()
    mockClient({ unlinkIdentity: unlink })
    const only = identity("google")
    expect(await unlinkProvider(only, [only])).toMatchObject({ code: "single_identity_not_deletable" })
    expect(unlink).not.toHaveBeenCalled()
  })

  it("removes one of two methods and refreshes the session", async () => {
    const unlink = vi.fn(async () => ({ data: {}, error: null }))
    const refresh = vi.fn(async () => ({ data: {}, error: null }))
    mockClient({ unlinkIdentity: unlink, refreshSession: refresh })
    const google = identity("google")
    expect(await unlinkProvider(google, [google, identity("email")])).toEqual({ error: null })
    expect(unlink).toHaveBeenCalledWith(google)
    expect(refresh).toHaveBeenCalled()
  })

  it("passes on the server's guard too", async () => {
    mockClient({ unlinkIdentity: vi.fn(async () => ({ data: null, error: { code: "single_identity_not_deletable" } })) })
    const g = identity("google")
    expect((await unlinkProvider(g, [g, identity("facebook")])).error).toMatch(/only way to sign in/)
  })
})

describe("sign out and delete", () => {
  it("signs out everywhere with the global scope", async () => {
    const out = vi.fn(async () => ({ error: null }))
    mockClient({ signOut: out })
    await signOut("global")
    expect(out).toHaveBeenCalledWith({ scope: "global" })
  })

  it("does not delete (or touch photos) while the person is a project's only owner", async () => {
    const rpc = vi.fn(async () => ({ data: { deleted: false, sole_owner_of: ["Acme"] }, error: null }))
    const remove = vi.fn()
    mockClient({ signOut: vi.fn() }, rpc, { list: vi.fn(async () => ({ data: [{ name: "a.png" }] })), remove })
    expect(await deleteAccount("u1")).toEqual({ deleted: false, soleOwnerOf: ["Acme"] })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith("delete_my_account", { p_check_only: true })
    expect(remove).not.toHaveBeenCalled()
  })

  it("deletes, removes the photo and signs this browser out", async () => {
    const rpc = vi.fn(async (_name: string, args?: object) => ({ data: args ? { deleted: false, sole_owner_of: [] } : { deleted: true }, error: null }))
    const remove = vi.fn()
    const out = vi.fn()
    mockClient({ signOut: out }, rpc, { list: vi.fn(async () => ({ data: [{ name: "a.png" }] })), remove })
    expect(await deleteAccount("u1")).toEqual({ deleted: true })
    expect(remove).toHaveBeenCalledWith(["u1/a.png"])
    expect(out).toHaveBeenCalledWith({ scope: "local" })
  })
})
