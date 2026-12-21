import { IS_RELEASE } from "./release"
import { describe, expect, it } from "vitest"
import {
  GENERIC_SIGN_IN,
  RATE_LIMITED,
  authErrorMessage,
  callbackProblem,
  callbackUrl,
  canUnlink,
  cooldownLeft,
  deleteAccountOutcome,
  hasPassword,
  initialsOf,
  isEmail,
  isRecentSignIn,
  lastSignInAt,
  maskEmail,
  parseCallback,
  passwordProblems,
  signInMethods,
  readOAuthProviders,
  type IdentityLike,
} from "./auth-rules"

const jwt = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`
const id = (provider: string, email?: string): IdentityLike => ({ identity_id: `${provider}-1`, provider, identity_data: email ? { email } : {} })

describe("passwordProblems", () => {
  it("needs at least 10 characters", () => {
    expect(passwordProblems("short1!")).toContain("short")
    expect(passwordProblems("long enough pass")).toEqual([])
  })
  it("rejects the email, common passwords and repeats", () => {
    expect(passwordProblems("sonnypham-2026", "sonnypham@example.com")).toContain("email")
    expect(passwordProblems("Password123")).toContain("common")
    expect(passwordProblems("aaaaaaaaaaaa")).toContain("common")
  })
  it("rejects more than 72 bytes (bcrypt limit)", () => {
    expect(passwordProblems("é".repeat(40))).toContain("long")
  })
})

describe("authErrorMessage", () => {
  it("never says whether an email exists on sign-in", () => {
    expect(authErrorMessage({ code: "invalid_credentials" }, "sign-in")).toBe(GENERIC_SIGN_IN)
    expect(authErrorMessage({ code: "user_not_found" }, "sign-in")).toBe(GENERIC_SIGN_IN)
    expect(authErrorMessage({ code: "unknown", message: "User sonny@x.com not found" }, "sign-in")).toBe(GENERIC_SIGN_IN)
  })
  it("stays silent on forgot password and resend (the screen is the same either way)", () => {
    expect(authErrorMessage({ code: "user_not_found" }, "forgot")).toBe("")
    expect(authErrorMessage({ code: "email_not_confirmed" }, "resend")).toBe("")
  })
  it("explains rate limits and weak or leaked passwords", () => {
    expect(authErrorMessage({ code: "over_email_send_rate_limit" }, "forgot")).toBe(RATE_LIMITED)
    expect(authErrorMessage({ status: 429 }, "sign-in")).toBe(RATE_LIMITED)
    expect(authErrorMessage({ code: "weak_password", reasons: ["pwned"] }, "sign-up")).toMatch(/data breach/)
    expect(authErrorMessage({ code: "weak_password", reasons: ["length"] }, "reset")).toMatch(/10 characters/)
  })
  it("maps the linking guard errors", () => {
    expect(authErrorMessage({ code: "single_identity_not_deletable" }, "unlink")).toMatch(/only way to sign in/)
    expect(authErrorMessage({ code: "identity_already_exists" }, "link")).toMatch(/already connected/)
    expect(authErrorMessage({ code: "manual_linking_disabled" }, "link")).toMatch(/turned off/)
    expect(authErrorMessage({ code: "manual_linking_disabled" }, "unlink")).toMatch(/turned off/)
  })
  it("returns nothing without an error", () => {
    expect(authErrorMessage(null, "sign-in")).toBe("")
  })
})

describe("callback", () => {
  it("reads the code and keeps next internal only", () => {
    expect(parseCallback("https://app.test/auth/callback?code=abc&next=%2F%23account")).toMatchObject({ code: "abc", next: "/#account", error: null })
    expect(parseCallback("https://app.test/auth/callback?code=abc&next=https%3A%2F%2Fevil.test").next).toBe("/")
    expect(parseCallback("https://app.test/auth/callback?code=abc&next=%2F%2Fevil.test").next).toBe("/")
    expect(parseCallback("https://app.test/auth/callback?code=abc&next=%2F%5Cevil.test").next).toBe("/")
  })
  it("reads errors from the query or the fragment", () => {
    const p = parseCallback("https://app.test/auth/callback?error=invalid_request#error=invalid_request&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user")
    expect(p.errorCode).toBe("identity_already_exists")
    expect(callbackProblem(p, true)).toMatchObject({ title: "Already connected elsewhere", action: { href: "/#account" } })
  })
  it("explains a Facebook account without email and an expired link", () => {
    expect(callbackProblem({ error: "server_error", errorCode: null, errorDescription: "Error getting user email from external provider" }).title).toBe(IS_RELEASE ? "Email required" : "No email from Facebook")
    expect(callbackProblem({ error: "access_denied", errorCode: "otp_expired", errorDescription: "Email link is invalid or has expired" }).title).toBe("This link has expired")
    expect(callbackProblem({ error: "access_denied", errorCode: null, errorDescription: "User denied" }).title).toBe("Sign-in was cancelled")
    expect(callbackProblem({ error: "access_denied", errorCode: "provider_email_needs_verification", errorDescription: "Unverified email" }).title).toBe("Verify your email first")
  })
  it("builds the redirect URL with a safe next", () => {
    expect(callbackUrl("https://app.test")).toBe("https://app.test/auth/callback")
    expect(callbackUrl("https://app.test", "/reset-password")).toBe("https://app.test/auth/callback?next=%2Freset-password")
    expect(callbackUrl("https://app.test", "https://evil.test")).toBe("https://app.test/auth/callback")
  })
})

describe("sign-in methods and the last-method guard", () => {
  it("lists email, Google and Facebook in order", () => {
    const rows = signInMethods([id("google", "a@x.com"), id("email", "a@x.com")], ["google", "facebook"])
    expect(rows.map((r) => [r.provider, r.connected, r.canRemove])).toEqual([
      ["email", true, true],
      ["google", true, true],
      ["facebook", false, false],
    ])
    expect(rows[1]!.email).toBe("a@x.com")
  })
  it("hides Facebook unless it is switched on or the account already uses it", () => {
    expect(readOAuthProviders(undefined)).toEqual(["google"])
    expect(readOAuthProviders("1")).toEqual(["google", "facebook"])
    expect(signInMethods([id("email")], ["google"]).map((r) => r.provider)).toEqual(["email", "google"])
    expect(signInMethods([id("email"), id("facebook")], ["google"]).map((r) => r.provider)).toEqual(["email", "google", "facebook"])
  })
  it("never lets the only method be removed", () => {
    expect(canUnlink([id("google")])).toBe(false)
    expect(signInMethods([id("google")]).find((r) => r.provider === "google")!.canRemove).toBe(false)
    expect(canUnlink([id("google"), id("facebook")])).toBe(true)
  })
  it("counts unknown providers toward the guard but does not show them", () => {
    const rows = signInMethods([id("google"), id("github")], ["google", "facebook"])
    expect(rows).toHaveLength(3)
    expect(rows.find((r) => r.provider === "google")!.canRemove).toBe(true)
  })
  it("knows when a password is set", () => {
    expect(hasPassword([id("google")])).toBe(false)
    expect(hasPassword([id("google"), id("email")])).toBe(true)
  })
})

describe("recent sign-in", () => {
  const now = Date.UTC(2026, 11, 13, 12, 0, 0)
  const at = (msAgo: number) => jwt({ amr: [{ method: "password", timestamp: Math.floor((now - msAgo) / 1000) }] })
  it("reads the newest amr timestamp", () => {
    const token = jwt({ amr: [{ method: "oauth", timestamp: 100 }, { method: "otp", timestamp: 200 }] })
    expect(lastSignInAt(token)).toBe(200_000)
    expect(lastSignInAt("not-a-jwt")).toBeNull()
    expect(lastSignInAt(null)).toBeNull()
  })
  it("is recent for 10 minutes only", () => {
    expect(isRecentSignIn(at(60_000), now)).toBe(true)
    expect(isRecentSignIn(at(11 * 60_000), now)).toBe(false)
    expect(isRecentSignIn(jwt({}), now)).toBe(false)
  })
})

describe("helpers", () => {
  it("counts down the resend cooldown", () => {
    expect(cooldownLeft(null, 1000)).toBe(0)
    expect(cooldownLeft(0, 1000)).toBe(59)
    expect(cooldownLeft(0, 61_000)).toBe(0)
  })
  it("masks emails and checks them", () => {
    expect(maskEmail("sonny@example.com")).toBe("so•••@example.com")
    expect(isEmail("a@b.co")).toBe(true)
    expect(isEmail("a@b")).toBe(false)
  })
  it("reads delete_my_account() replies", () => {
    expect(deleteAccountOutcome({ deleted: true })).toEqual({ deleted: true })
    expect(deleteAccountOutcome({ deleted: false, sole_owner_of: ["Acme"] })).toEqual({ deleted: false, soleOwnerOf: ["Acme"] })
    expect(deleteAccountOutcome(null)).toEqual({ deleted: false, soleOwnerOf: [] })
  })
  it("makes initials", () => {
    expect(initialsOf("Sonny Pham")).toBe("SP")
    expect(initialsOf("", "demo@x.com")).toBe("D")
  })
})
