"use client"

import * as React from "react"
import { IS_RELEASE } from "@/lib/release"
import { redirect, useRouter } from "next/navigation"
import { signInWithProvider, signUp, useSession } from "@/lib/auth"
import { isEmail, passwordProblems, type OAuthProvider } from "@/lib/auth-rules"
import { afterLogin } from "@/lib/entry-path"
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

export default function SignUpPage() {
  if (IS_RELEASE) redirect("/sign-in")
  return <SignUpForm />
}

// Create an account. Email sign-ups must confirm their address before they
// get in (Supabase "Confirm email"); Google and Facebook come back signed in.
function SignUpForm() {
  const router = useRouter()
  const session = useSession()
  const [name, setName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  const [submitted, setSubmitted] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [provider, setProvider] = React.useState<OAuthProvider | null>(null)
  const submitting = React.useRef(false)

  React.useEffect(() => {
    if (!session.loading && session.signedIn && !busy && !provider) {
      router.replace(afterLogin(currentNext()))
    }
  }, [session.loading, session.signedIn, busy, provider, router])

  const cleanEmail = email.trim()
  const emailError = touched
    ? !cleanEmail
      ? "Enter your email address."
      : !isEmail(cleanEmail)
        ? "Enter a valid email address."
        : null
    : null
  const passwordOk = passwordProblems(password, cleanEmail).length === 0
  const passwordError = submitted && !password ? "Enter a password." : null

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || provider || submitting.current) return
    const nextName = name.trim()
    const nextEmail = email.trim()
    setTouched(true)
    setSubmitted(true)
    if (nextEmail !== email) setEmail(nextEmail)
    if (!isEmail(nextEmail) || passwordProblems(password, nextEmail).length > 0) return

    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await signUp({ name: nextName, email: nextEmail, password })
      if (result.error) {
        setError(result.error)
        setBusy(false)
        submitting.current = false
        return
      }
      if (result.needsConfirmation) {
        rememberPending({ email: nextEmail, kind: "signup", sentAt: Date.now() })
        router.replace("/check-email")
        return
      }
      // Confirmations off (local stacks only): already signed in.
      router.replace(afterLogin(currentNext()))
    } catch {
      setError("We couldn't create your account right now. Please try again.")
      setBusy(false)
      submitting.current = false
    }
  }

  async function onProvider(p: OAuthProvider) {
    if (busy || provider) return
    setProvider(p)
    setError(null)
    try {
      const result = await signInWithProvider(p, currentNext())
      if (result.error) {
        setError(result.error)
        setProvider(null)
      }
    } catch {
      setError("We couldn't start that sign-in. Please try again.")
      setProvider(null)
    }
  }

  if (session.loading || session.signedIn) return <OpeningWorkspace />

  return (
    <AuthCard
      title="Create your account"
      description="Create your RevenuesRocket.ai account and start building website assistants in minutes."
      footer={<>Already have an account? <TextLink href="/sign-in">Sign in</TextLink></>}
    >
      <ProviderButtons busy={provider} onPick={(p) => void onProvider(p)} />
      <Divider label="or sign up with email" />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field id="name" label="Your name">
          <TextInput
            id="name"
            autoComplete="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (error) setError(null)
            }}
            placeholder="Alex Morgan"
          />
        </Field>
        <Field id="email" label="Email" error={emailError}>
          <TextInput
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (error) setError(null)
            }}
            onBlur={() => {
              setTouched(true)
              if (email.trim() !== email) setEmail(email.trim())
            }}
            aria-invalid={!!emailError}
            aria-describedby={emailError ? "email-error" : undefined}
            placeholder="you@company.com"
            required
          />
        </Field>
        <Field id="password" label="Password" error={passwordError}>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (error) setError(null)
            }}
            aria-invalid={submitted && !passwordOk}
            aria-describedby={passwordError ? "password-error" : undefined}
            showRules
            email={cleanEmail}
            required
          />
        </Field>
        {error && <Banner tone="error">{error}</Banner>}
        <PrimaryButton type="submit" busy={busy} disabled={!!provider}>
          {busy ? "Creating account…" : "Create account"}
        </PrimaryButton>
        <p className="text-center text-[12.5px] leading-relaxed text-faint">
          We&apos;ll email you a link to confirm your address before you can sign in.
        </p>
      </form>
    </AuthCard>
  )
}
