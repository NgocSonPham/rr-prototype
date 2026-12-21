"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { CheckIcon, LinkIcon } from "lucide-react"
import { updatePassword, useSession } from "@/lib/auth"
import { passwordProblems } from "@/lib/auth-rules"
import { AuthCard, Banner, Field, PasswordInput, PrimaryButton, SecondaryButton, StatusIcon, TextLink } from "@/components/auth/auth-ui"

// Set a new password. Reached from the reset email through /auth/callback,
// which exchanged the one-time code for a short session in this browser.
export default function ResetPasswordPage() {
  const router = useRouter()
  const session = useSession()
  const [password, setPassword] = React.useState("")
  const [confirm, setConfirm] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [done, setDone] = React.useState(false)

  if (session.loading) return <AuthCard title="Set a new password" description={" "} />

  if (!session.signedIn && !done)
    return (
      <AuthCard
        icon={<StatusIcon tone="red"><LinkIcon /></StatusIcon>}
        title="This link has expired"
        description="Reset links work once, for an hour, in the browser where you asked for them. Ask for a new one."
        footer={<TextLink href="/sign-in">Back to sign in</TextLink>}
      >
        <SecondaryButton type="button" onClick={() => router.push("/forgot-password")}>Send a new link</SecondaryButton>
      </AuthCard>
    )

  if (done)
    return (
      <AuthCard
        icon={<StatusIcon tone="green"><CheckIcon /></StatusIcon>}
        title="Password updated"
        description="Use your new password next time you sign in."
      >
        <PrimaryButton type="button" onClick={() => router.replace("/")}>Continue</PrimaryButton>
      </AuthCard>
    )

  const problems = passwordProblems(password, session.email)
  const mismatch = touched && confirm !== password ? "The two passwords don't match." : null

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (problems.length || confirm !== password) return
    setBusy(true)
    setError(null)
    const result = await updatePassword(password)
    setBusy(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setDone(true)
  }

  return (
    <AuthCard
      title="Set a new password"
      description={session.email ? <>For {session.email}. Other devices stay signed in until you sign them out in Account.</> : undefined}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field id="new-password" label="New password">
          <PasswordInput id="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} showRules email={session.email} aria-invalid={touched && problems.length > 0} />
        </Field>
        <Field id="confirm-password" label="Repeat new password" error={mismatch}>
          <PasswordInput id="confirm-password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!mismatch} />
        </Field>
        {error && <Banner tone="error">{error}</Banner>}
        <PrimaryButton type="submit" busy={busy}>{busy ? "Saving…" : "Save new password"}</PrimaryButton>
      </form>
    </AuthCard>
  )
}
