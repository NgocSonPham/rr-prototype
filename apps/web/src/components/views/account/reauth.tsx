"use client"

// "Confirm it's you": before removing a sign-in method, changing the password
// or email, or deleting the account, the session must come from a sign-in in
// the last 10 minutes (the `amr` time in the access token). Otherwise this
// dialog asks for the password, or emails a one-time sign-in link, or sends the
// person through Google / Facebook again.

import * as React from "react"
import { MailIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { hasRecentSignIn, reauthWithPassword, sendReauthLink, signInWithProvider } from "@/lib/auth"
import { PROVIDER_LABEL, maskEmail, type OAuthProvider } from "@/lib/auth-rules"
import { Banner, Field, PasswordInput, PrimaryButton, PROVIDER_MARK, SecondaryButton } from "@/components/auth/auth-ui"

type Options = { email: string | null; hasPassword: boolean; providers: OAuthProvider[] }

export function useReauth(options: Options) {
  const [open, setOpen] = React.useState(false)
  const resolver = React.useRef<((ok: boolean) => void) | null>(null)

  const ensure = React.useCallback(async (): Promise<boolean> => {
    if (await hasRecentSignIn()) return true
    setOpen(true)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  const close = (ok: boolean) => {
    setOpen(false)
    resolver.current?.(ok)
    resolver.current = null
  }

  const dialog = <ReauthDialog open={open} onDone={close} {...options} />
  return { ensure, dialog }
}

function ReauthDialog({ open, onDone, email, hasPassword, providers }: Options & { open: boolean; onDone: (ok: boolean) => void }) {
  const [password, setPassword] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<"password" | "link" | OAuthProvider | null>(null)
  const [linkSent, setLinkSent] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    // Fresh dialog each time it opens.
    /* eslint-disable react-hooks/set-state-in-effect */
    setPassword("")
    setError(null)
    setLinkSent(false)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open])

  async function confirmPassword(e: React.FormEvent) {
    e.preventDefault()
    if (!email) return
    setBusy("password")
    setError(null)
    const result = await reauthWithPassword(email, password)
    setBusy(null)
    if (result.error) return setError(result.error)
    onDone(true)
  }

  async function emailLink() {
    if (!email) return
    setBusy("link")
    setError(null)
    const result = await sendReauthLink(email)
    setBusy(null)
    if (result.error) return setError(result.error)
    setLinkSent(true)
  }

  async function provider(p: OAuthProvider) {
    setBusy(p)
    const result = await signInWithProvider(p, "/#account")
    if (result.error) {
      setError(result.error)
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onDone(false)}>
      <DialogContent className="gap-5 bg-card sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="text-[18px]">Confirm it&apos;s you</DialogTitle>
          <DialogDescription className="text-[13.5px] leading-relaxed">
            For your security, sign in again before changing how you sign in. You won&apos;t be asked again for 10 minutes.
          </DialogDescription>
        </DialogHeader>
        {linkSent ? (
          <Banner tone="success">
            We sent a sign-in link to {email ? maskEmail(email) : "your email"}. Open it in this browser, then try again.
          </Banner>
        ) : (
          <div className="flex flex-col gap-3">
            {hasPassword && email && (
              <form onSubmit={confirmPassword} className="flex flex-col gap-3">
                <Field id="reauth-password" label="Your password">
                  <PasswordInput id="reauth-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
                </Field>
                <PrimaryButton type="submit" busy={busy === "password"} disabled={!password || !!busy}>Confirm</PrimaryButton>
              </form>
            )}
            {providers.map((p) => {
              const Mark = PROVIDER_MARK[p]
              return (
                <SecondaryButton key={p} type="button" busy={busy === p} disabled={!!busy} onClick={() => void provider(p)}>
                  {busy !== p && <Mark />}
                  Continue with {PROVIDER_LABEL[p]}
                </SecondaryButton>
              )
            })}
            {email && (
              <SecondaryButton type="button" busy={busy === "link"} disabled={!!busy} onClick={() => void emailLink()}>
                {busy !== "link" && <MailIcon className="size-[18px] text-muted-foreground" />}
                Email me a sign-in link
              </SecondaryButton>
            )}
            {error && <Banner tone="error">{error}</Banner>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
