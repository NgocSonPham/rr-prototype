"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { sendPasswordReset } from "@/lib/auth"
import { isEmail, OAUTH_PROVIDERS, PROVIDER_LABEL } from "@/lib/auth-rules"
import { AuthCard, Banner, Field, PrimaryButton, TextInput, TextLink, rememberPending } from "@/components/auth/auth-ui"

// Forgot password: whatever the email, the next screen is the same ("if it
// has an account, we sent a link"), so nobody can test which emails exist.
export default function ForgotPasswordPage() {
  const router = useRouter()
  const [email, setEmail] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const emailError = touched && !isEmail(email) ? "Enter a valid email address." : null

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (!isEmail(email)) return
    setBusy(true)
    setError(null)
    const result = await sendPasswordReset(email)
    // Only a rate limit is worth saying; anything else looks like success.
    if (result.error) {
      setError(result.error)
      setBusy(false)
      return
    }
    rememberPending({ email: email.trim(), kind: "reset", sentAt: Date.now() })
    router.replace("/check-email")
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Enter the email you sign in with. We'll send you a link to choose a new password."
      footer={<>Remembered it? <TextLink href="/sign-in">Back to sign in</TextLink></>}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field id="email" label="Email" error={emailError}>
          <TextInput
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!emailError}
            placeholder="you@company.com"
            required
          />
        </Field>
        {error && <Banner tone="error">{error}</Banner>}
        <PrimaryButton type="submit" busy={busy}>
          {busy ? "Sending…" : "Send reset link"}
        </PrimaryButton>
        <p className="text-center text-[12.5px] leading-relaxed text-faint">
          Signed up with {OAUTH_PROVIDERS.map((p) => PROVIDER_LABEL[p]).join(" or ")}? Use that button on the sign-in page instead.
        </p>
      </form>
    </AuthCard>
  )
}
