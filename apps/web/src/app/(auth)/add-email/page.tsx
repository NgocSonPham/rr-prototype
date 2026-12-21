"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { changeEmail, signOut, useSession } from "@/lib/auth"
import { afterLogin as safeNext } from "@/lib/entry-path"
import { isEmail } from "@/lib/auth-rules"
import { AuthCard, Banner, Field, PrimaryButton, TextInput, currentNext, rememberPending } from "@/components/auth/auth-ui"

// Facebook can sign someone in without sharing an email address. We need one
// (sign-in links, password reset, notices), so we ask for it and Supabase sends
// a confirmation link to it before it is saved on the account. Nothing is
// linked on an unconfirmed address.
export default function AddEmailPage() {
  const router = useRouter()
  const session = useSession()
  const [email, setEmail] = React.useState("")
  const [touched, setTouched] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (session.loading) return
    if (!session.signedIn) router.replace("/sign-in")
    else if (session.user?.email) router.replace(safeNext(currentNext()))
  }, [session.loading, session.signedIn, session.user?.email, router])

  const emailError = touched && !isEmail(email) ? "Enter a valid email address." : null

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (!isEmail(email)) return
    setBusy(true)
    setError(null)
    const result = await changeEmail(email)
    setBusy(false)
    if (result.error) return setError(result.error)
    rememberPending({ email: email.trim(), kind: "add-email", sentAt: Date.now() })
    router.replace("/check-email")
  }

  return (
    <AuthCard
      title="Add your email"
      description="Facebook didn't share an email address. Add one so we can send you sign-in links and important notices. We'll ask you to confirm it."
      footer={
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => void signOut().then(() => router.replace("/sign-in"))}>
          Sign out
        </button>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field id="email" label="Email" error={emailError}>
          <TextInput id="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!emailError} placeholder="you@company.com" required />
        </Field>
        {error && <Banner tone="error">{error}</Banner>}
        <PrimaryButton type="submit" busy={busy}>{busy ? "Sending…" : "Send confirmation link"}</PrimaryButton>
      </form>
    </AuthCard>
  )
}
