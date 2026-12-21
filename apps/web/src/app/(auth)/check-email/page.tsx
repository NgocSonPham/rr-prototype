"use client"

import * as React from "react"
import { IS_RELEASE } from "@/lib/release"
import { MailIcon } from "lucide-react"
import { resendConfirmation, sendPasswordReset } from "@/lib/auth"
import { cooldownLeft, maskEmail } from "@/lib/auth-rules"
import { AuthCard, Banner, SecondaryButton, StatusIcon, TextLink, readPending, rememberPending, type Pending } from "@/components/auth/auth-ui"

const COPY = {
  signup: {
    title: "Check your email",
    body: (to: React.ReactNode) => <>We sent a confirmation link to {to}. Open it on this device to {IS_RELEASE ? "confirm your email" : "finish creating your account"}.</>,
  },
  reset: {
    title: "Check your email",
    body: (to: React.ReactNode) => <>If {to} has an account, we sent it a link to choose a new password. The link works once and expires in an hour.</>,
  },
  "add-email": {
    title: "Confirm your email",
    body: (to: React.ReactNode) => <>We sent a link to {to}. Open it to add this email to your account.</>,
  },
  "email-change": {
    title: "Confirm your new email",
    body: (to: React.ReactNode) => <>We sent a link to {to} and one to your current address. Open both to finish the change.</>,
  },
} as const

// "Check your email" after sign-up, forgot password or an email change. The
// address comes from sessionStorage (never the URL). Resend waits 60 seconds.
export default function CheckEmailPage() {
  const [pending, setPending] = React.useState<Pending | null>(null)
  const [ready, setReady] = React.useState(false)
  const [now, setNow] = React.useState(() => Date.now())
  const [sending, setSending] = React.useState(false)
  const [notice, setNotice] = React.useState<{ tone: "success" | "error"; text: string } | null>(null)

  React.useEffect(() => {
    // Read once after mount (sessionStorage is not there during the static build).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(readPending())
    setReady(true)
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const kind = pending?.kind ?? "signup"
  const copy = COPY[kind]
  const retry = kind === "reset" ? <TextLink href="/forgot-password">try another email</TextLink>
    : kind === "signup" ? (IS_RELEASE ? null : <TextLink href="/sign-up">use another email</TextLink>)
    : kind === "add-email" ? <TextLink href="/add-email">use another email</TextLink>
    : <TextLink href="/#account">change it again</TextLink>
  const to = pending ? <strong className="font-semibold text-foreground">{maskEmail(pending.email)}</strong> : "your inbox"
  const wait = cooldownLeft(pending?.sentAt ?? null, now)

  async function resend() {
    if (!pending || wait > 0) return
    setSending(true)
    setNotice(null)
    const result = kind === "reset" ? await sendPasswordReset(pending.email) : await resendConfirmation(pending.email)
    setSending(false)
    if (result.error) {
      setNotice({ tone: "error", text: result.error })
      return
    }
    const next = { ...pending, sentAt: Date.now() }
    rememberPending(next)
    setPending(next)
    setNotice({ tone: "success", text: "Sent. It can take a minute to arrive." })
  }

  return (
    <AuthCard
      icon={<StatusIcon tone="blue"><MailIcon /></StatusIcon>}
      title={copy.title}
      description={ready ? copy.body(to) : "\u00a0"}
      footer={kind === "email-change" || kind === "add-email" ? <TextLink href="/#account">Back to Account</TextLink> : <TextLink href="/sign-in">Back to sign in</TextLink>}
    >
      <div className="flex flex-col gap-3">
        {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
        {(kind === "signup" || kind === "reset") && (
          <SecondaryButton type="button" onClick={() => void resend()} busy={sending} disabled={!pending || wait > 0}>
            {wait > 0 ? `Send again in ${wait}s` : "Send the link again"}
          </SecondaryButton>
        )}
        <p className="text-center text-[12.5px] leading-relaxed text-faint">
          {retry ? <>Nothing there? Check spam, or {retry}.</> : "Nothing there? Check your spam folder."}
        </p>
      </div>
    </AuthCard>
  )
}
