"use client"

import * as React from "react"
import { IS_RELEASE } from "@/lib/release"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { resendConfirmation, signIn, signInWithProvider, useSession } from "@/lib/auth"
import { isEmail, type OAuthProvider } from "@/lib/auth-rules"
import { afterLogin } from "@/lib/entry-path"
import * as config from "@/lib/data/client"
import { DEMO_EMAIL } from "@/lib/data/client"
import {
  AuthCard,
  Banner,
  Divider,
  Field,
  OpeningWorkspace,
  PasswordInput,
  PrimaryButton,
  ProviderButtons,
  TextInput,
  TextLink,
  currentNext,
  rememberPending,
} from "@/components/auth/auth-ui"

// Sign in: Google, Facebook or email + password. Errors never say whether an
// email has an account. ?next= (e.g. a deep link) is resolved by afterLogin().
export default function SignInPage() {
  const router = useRouter()
  const session = useSession()
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [emailTouched, setEmailTouched] = React.useState(false)
  const [passwordTouched, setPasswordTouched] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [unconfirmed, setUnconfirmed] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [resending, setResending] = React.useState(false)
  const [provider, setProvider] = React.useState<OAuthProvider | null>(null)
  const submitting = React.useRef(false)

  const cleanEmail = email.trim()
  const emailError = emailTouched
    ? !cleanEmail
      ? "Enter your email address."
      : !isEmail(cleanEmail)
        ? "Enter a valid email address."
        : null
    : null
  const passwordError = passwordTouched && !password ? "Enter your password." : null

  function clearError() {
    if (error || unconfirmed) {
      setError(null)
      setUnconfirmed(false)
    }
  }

  // Already signed in (e.g. the back button): go on.
  React.useEffect(() => {
    if (!session.loading && session.signedIn && !busy && !provider) {
      router.replace(afterLogin(currentNext()))
    }
  }, [session.loading, session.signedIn, busy, provider, router])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || provider || submitting.current) return
    const nextEmail = email.trim()
    setEmailTouched(true)
    setPasswordTouched(true)
    if (nextEmail !== email) setEmail(nextEmail)
    if (!isEmail(nextEmail) || !password) return

    submitting.current = true
    setBusy(true)
    setError(null)
    setUnconfirmed(false)
    try {
      const result = await signIn(nextEmail, password)
      if (result.error) {
        setError(result.error)
        setUnconfirmed(result.code === "email_not_confirmed")
        setBusy(false)
        submitting.current = false
        return
      }
      router.replace(afterLogin(currentNext()))
    } catch {
      setError("We couldn't sign you in right now. Please try again.")
      setBusy(false)
      submitting.current = false
    }
  }

  async function onProvider(p: OAuthProvider) {
    if (busy || provider) return
    setProvider(p)
    setError(null)
    setUnconfirmed(false)
    try {
      const result = await signInWithProvider(p, currentNext())
      // On success the browser is already leaving for the provider.
      if (result.error) {
        setError(result.error)
        setProvider(null)
      }
    } catch {
      setError("We couldn't start that sign-in. Please try again.")
      setProvider(null)
    }
  }

  async function onResend() {
    if (resending) return
    const nextEmail = email.trim()
    if (!isEmail(nextEmail)) {
      setEmailTouched(true)
      setError(null)
      setUnconfirmed(false)
      return
    }
    setResending(true)
    try {
      await resendConfirmation(nextEmail)
      rememberPending({ email: nextEmail, kind: "signup", sentAt: Date.now() })
      router.push("/check-email")
    } catch {
      setError("We couldn't resend the confirmation link. Please try again.")
    } finally {
      setResending(false)
    }
  }

  if (session.loading || session.signedIn) return <OpeningWorkspace />

  return (
    <AuthCard
      title="Sign in"
      description="Welcome back. Sign in to your RevenuesRocket.ai account."
      footer={(!IS_RELEASE || !!DEMO_EMAIL) && (
        <>
          {!IS_RELEASE && <>New to RevenuesRocket.ai? <TextLink href="/sign-up">Create an account</TextLink></>}
          {DEMO_EMAIL && <p className="mt-3 text-[12.5px] text-faint">Demo account: {DEMO_EMAIL}</p>}
        </>
      )}
    >
      {!IS_RELEASE && (
        <>
          <ProviderButtons busy={provider} onPick={(p) => void onProvider(p)} />
          <Divider label="or sign in with email" />
        </>
      )}
      {("IS_MOCK" in config && config.IS_MOCK) && <a className="block mb-4 text-primary" href="/app">Open local demo</a>}
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field id="email" label="Email" error={emailError}>
          <TextInput
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              clearError()
            }}
            onBlur={() => {
              setEmailTouched(true)
              if (email.trim() !== email) setEmail(email.trim())
            }}
            aria-invalid={!!emailError}
            aria-describedby={emailError ? "email-error" : undefined}
            placeholder="you@company.com"
            required
          />
        </Field>
        <Field
          id="password"
          label="Password"
          error={passwordError}
          aside={<Link href="/forgot-password" className="text-[13px] font-medium text-primary hover:underline">Forgot password?</Link>}
        >
          <PasswordInput
            id="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              clearError()
            }}
            onBlur={() => setPasswordTouched(true)}
            aria-invalid={!!passwordError}
            aria-describedby={passwordError ? "password-error" : undefined}
            required
          />
        </Field>
        {error && (
          <Banner tone="error">
            {error}
            {unconfirmed && (
              <button
                type="button"
                onClick={() => void onResend()}
                disabled={resending}
                className="ml-1 font-semibold underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {resending ? "Sending…" : "Send the link again"}
              </button>
            )}
          </Banner>
        )}
        <PrimaryButton type="submit" busy={busy} disabled={!!provider}>
          {busy ? "Signing in…" : "Sign in"}
        </PrimaryButton>
      </form>
    </AuthCard>
  )
}
