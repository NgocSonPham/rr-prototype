"use client"

// Account (the person, not the project): profile, sign-in methods with link /
// unlink, password, sign out everywhere, delete account. Everything goes
// through lib/auth.ts; the guards (last method, recent sign-in, sole owner) are
// in lib/auth-rules.ts and the delete_my_account() SQL function.

import * as React from "react"
import { IS_RELEASE } from "@/lib/release"
import { useRouter } from "next/navigation"
import type { UserIdentity } from "@supabase/supabase-js"
import { CheckCircle2Icon, KeyRoundIcon, LogOutIcon, MonitorSmartphoneIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/views/website-agents/shell/skeleton"
import {
  changeEmail,
  deleteAccount,
  linkProvider,
  listIdentities,
  signOut,
  soleOwnedProjects,
  unlinkProvider,
  updatePassword,
  updateProfile,
  uploadAvatar,
  useSession,
} from "@/lib/auth"
import {
  DELETE_CONFIRM_WORD,
  hasPassword as hasPasswordOf,
  initialsOf,
  isEmail,
  maskEmail,
  passwordProblems,
  signInMethods,
  type OAuthProvider,
  type SignInMethod,
} from "@/lib/auth-rules"
import { IS_MOCK } from "@/lib/data/client"
import { cn } from "@/lib/utils"
import { Banner, Field, PasswordInput, PROVIDER_MARK, TextInput } from "@/components/auth/auth-ui"
import { useReauth } from "./reauth"

type Notice = { tone: "success" | "error" | "info"; text: string } | null

export function AccountView({ embedded = false }: { embedded?: boolean } = {}) {
  const router = useRouter()
  const session = useSession()
  const user = session.user
  const [identities, setIdentities] = React.useState<UserIdentity[] | null>(null)

  const reload = React.useCallback(async () => setIdentities(await listIdentities()), [])
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once the session is there
    if (session.signedIn) void reload()
  }, [session.signedIn, reload])

  const linked = (identities ?? []).map((i) => i.provider).filter((p): p is OAuthProvider => p === "google" || p === "facebook")
  const reauth = useReauth({ email: user?.email ?? null, hasPassword: hasPasswordOf(identities ?? []), providers: IS_RELEASE ? [] : linked })

  const mockCard = (
    <Card title="Account" description="Account settings need a live sign-in. This copy of the app runs on sample data." />
  )

  if (IS_MOCK) {
    return embedded ? (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4" data-testid="account-view">
        {mockCard}
      </div>
    ) : (
      <AccountFrame>{mockCard}</AccountFrame>
    )
  }

  const content = (
    <>
      {reauth.dialog}
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        {user ? <ProfileCard user={user} ensureRecent={reauth.ensure} /> : <Card title="Profile"><Skeleton className="h-[188px] w-full" /></Card>}
        <MethodsCard
          identities={identities}
          email={user?.email ?? null}
          emailConfirmed={!!user?.email_confirmed_at}
          ensureRecent={reauth.ensure}
          onChanged={reload}
        />
        <SessionsCard onSignedOut={() => router.replace("/sign-in")} />
        {user && <DeleteCard userId={user.id} ensureRecent={reauth.ensure} onDeleted={() => router.replace("/sign-in")} />}
      </div>
    </>
  )

  if (embedded) {
    return <div data-testid="account-view">{content}</div>
  }

  return <AccountFrame>{content}</AccountFrame>
}

function AccountFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto bg-background" data-testid="account-view">
      <div className="mx-auto w-full max-w-2xl px-4 py-5 sm:px-6 lg:py-7">
        <header className="mb-5">
          <h1 className="text-[22px] font-semibold tracking-tight">Account</h1>
          <p className="mt-1 text-[13.5px] text-muted-foreground">Your profile and how you sign in. These settings are yours, not the project&apos;s.</p>
        </header>
        {children}
      </div>
    </div>
  )
}

function Card({ title, description, children, tone, icon }: { title: string; description?: React.ReactNode; children?: React.ReactNode; tone?: "danger"; icon?: React.ReactNode }) {
  return (
    <section className={cn("rounded-xl border bg-card", tone === "danger" && "border-[#f3d0d0]")}>
      <div className="flex items-start gap-3 px-5 pt-4 pb-3 sm:px-6">
        {icon}
        <div className="min-w-0">
          <h2 className={cn("text-[15px] font-semibold", tone === "danger" && "text-destructive")}>{title}</h2>
          {description && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children && <div className="border-t px-5 py-4 sm:px-6">{children}</div>}
    </section>
  )
}

const smallButton =
  "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-card px-3.5 text-[13.5px] font-medium transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 sm:h-9"
const primarySmall =
  "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 sm:h-9"

// --- Profile -------------------------------------------------------------------------------------

function ProfileCard({ user, ensureRecent }: { user: NonNullable<ReturnType<typeof useSession>["user"]>; ensureRecent: () => Promise<boolean> }) {
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string; avatar_url?: string; picture?: string }
  const savedName = meta.full_name ?? meta.name ?? ""
  const avatar = meta.avatar_url ?? meta.picture ?? null
  const [name, setName] = React.useState(savedName)
  const [notice, setNotice] = React.useState<Notice>(null)
  const [busy, setBusy] = React.useState<"name" | "photo" | "email" | null>(null)
  const [editingEmail, setEditingEmail] = React.useState(false)
  const [newEmail, setNewEmail] = React.useState("")
  const file = React.useRef<HTMLInputElement>(null)

  async function saveName(e: React.FormEvent) {
    e.preventDefault()
    setBusy("name")
    const result = await updateProfile({ full_name: name.trim() })
    setBusy(null)
    setNotice(result.error ? { tone: "error", text: result.error } : { tone: "success", text: "Name saved." })
  }

  async function onPhoto(f: File | undefined) {
    if (!f) return
    setBusy("photo")
    const result = await uploadAvatar(user.id, f)
    setBusy(null)
    if (file.current) file.current.value = ""
    setNotice(result.error ? { tone: "error", text: result.error } : { tone: "success", text: "Photo updated." })
  }

  async function removePhoto() {
    setBusy("photo")
    const result = await updateProfile({ avatar_url: null })
    setBusy(null)
    setNotice(result.error ? { tone: "error", text: result.error } : null)
  }

  async function sendEmailChange(e: React.FormEvent) {
    e.preventDefault()
    if (!isEmail(newEmail)) return setNotice({ tone: "error", text: "Enter a valid email address." })
    if (!(await ensureRecent())) return
    setBusy("email")
    const result = await changeEmail(newEmail)
    setBusy(null)
    if (result.error) return setNotice({ tone: "error", text: result.error })
    setEditingEmail(false)
    setNewEmail("")
    setNotice({ tone: "info", text: "Check both inboxes: open the link sent to your current address and the one sent to the new address." })
  }

  return (
    <Card title="Profile" description="How you appear to people in your projects.">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" className="size-14 shrink-0 rounded-full border object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-foreground text-[17px] font-semibold text-white">{initialsOf(savedName, user.email)}</span>
          )}
          <div className="flex flex-wrap gap-2">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" id="avatar-file" onChange={(e) => void onPhoto(e.target.files?.[0])} />
            <button type="button" className={smallButton} disabled={busy === "photo"} onClick={() => file.current?.click()}>
              <UploadIcon className="size-4" aria-hidden />
              {busy === "photo" ? "Uploading…" : avatar ? "Change photo" : "Upload photo"}
            </button>
            {avatar && (
              <button type="button" className={cn(smallButton, "text-muted-foreground")} disabled={busy === "photo"} onClick={() => void removePhoto()}>
                Remove
              </button>
            )}
          </div>
        </div>

        <form onSubmit={saveName} className="flex flex-col gap-1.5">
          <label htmlFor="profile-name" className="text-[13.5px] font-medium">Name</label>
          <div className="flex gap-2">
            <TextInput id="profile-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="sm:h-9 sm:text-[14px]" />
            <button type="submit" className={primarySmall} disabled={busy === "name" || name.trim() === savedName.trim()}>
              {busy === "name" ? "Saving…" : "Save"}
            </button>
          </div>
        </form>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13.5px] font-medium">Email</span>
          {user.email ? (
            editingEmail ? (
              <form onSubmit={sendEmailChange} className="flex flex-col gap-2 sm:flex-row">
                <TextInput type="email" aria-label="New email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="new@company.com" className="sm:h-9 sm:text-[14px]" autoFocus />
                <div className="flex gap-2">
                  <button type="submit" className={primarySmall} disabled={busy === "email" || !newEmail}>{busy === "email" ? "Sending…" : "Send links"}</button>
                  <button type="button" className={smallButton} onClick={() => setEditingEmail(false)}>Cancel</button>
                </div>
              </form>
            ) : (
              <div className="flex min-h-9 flex-wrap items-center gap-2">
                <span className="min-w-0 truncate text-[14px]">{user.email}</span>
                {user.email_confirmed_at && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11.5px] font-semibold text-success">
                    <CheckCircle2Icon className="size-3" aria-hidden /> Verified
                  </span>
                )}
                <button type="button" className={cn(smallButton, "ml-auto")} onClick={() => setEditingEmail(true)}>Change email</button>
              </div>
            )
          ) : (
            <div className="flex items-center gap-2 text-[13.5px] text-muted-foreground">
              No email yet.
              <a href="/add-email" className="font-medium text-primary hover:underline">Add your email</a>
            </div>
          )}
          {user.new_email && (
            <p className="text-[12.5px] text-faint">Waiting for you to confirm {maskEmail(user.new_email)}. Open the links in both inboxes.</p>
          )}
        </div>
        {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      </div>
    </Card>
  )
}

// --- Sign-in methods -----------------------------------------------------------------------------

function MethodsCard({ identities, email, emailConfirmed, ensureRecent, onChanged }: {
  identities: UserIdentity[] | null
  email: string | null
  emailConfirmed: boolean
  ensureRecent: () => Promise<boolean>
  onChanged: () => Promise<void>
}) {
  const [notice, setNotice] = React.useState<Notice>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [removing, setRemoving] = React.useState<SignInMethod | null>(null)
  const [passwordOpen, setPasswordOpen] = React.useState(false)
  const methods = identities ? signInMethods(identities).filter(m => !IS_RELEASE || m.provider === "email") : null

  async function connect(p: OAuthProvider) {
    setBusy(p)
    setNotice(null)
    const result = await linkProvider(p)
    // On success the browser leaves for the provider and comes back to Account.
    if (result.error) {
      setNotice({ tone: "error", text: result.error })
      setBusy(null)
    }
  }

  async function askRemove(m: SignInMethod) {
    if (!m.canRemove) return
    if (!(await ensureRecent())) return
    setRemoving(m)
  }

  async function confirmRemove() {
    if (!removing?.identity || !identities) return
    setBusy(removing.provider)
    const identity = identities.find((i) => i.identity_id === removing.identity!.identity_id)!
    const result = await unlinkProvider(identity, identities)
    setBusy(null)
    setNotice(result.error ? { tone: "error", text: result.error } : { tone: "success", text: `${removing.label} removed. You can't sign in with it anymore.` })
    setRemoving(null)
    await onChanged()
  }

  async function openPassword() {
    if (!(await ensureRecent())) return
    setPasswordOpen(true)
  }

  return (
    <Card title="Sign-in methods" description={IS_RELEASE ? "Manage your password." : "Ways you can sign in to this account. Keep at least one."}>
      {!methods ? (
        <div className="flex flex-col gap-3" aria-busy>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[52px] w-full" />)}
        </div>
      ) : (
        <ul className="-my-1 divide-y">
          {methods.map((m) => (
            <MethodRow
              key={m.provider}
              method={m}
              busy={busy === m.provider}
              emailReady={!!email && emailConfirmed}
              onConnect={() => void connect(m.provider as OAuthProvider)}
              onRemove={() => void askRemove(m)}
              onPassword={() => void openPassword()}
            />
          ))}
        </ul>
      )}
      {!IS_RELEASE && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-faint">
          Signing in with Google using this account&apos;s verified email connects it automatically. Accounts with a different email can be connected here.
        </p>
      )}
      {notice && <div className="mt-3"><Banner tone={notice.tone}>{notice.text}</Banner></div>}

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="bg-card sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="text-[18px]">Remove {removing?.label}?</DialogTitle>
            <DialogDescription className="text-[13.5px] leading-relaxed">
              You won&apos;t be able to sign in with {removing?.label} anymore. You can connect it again later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button type="button" className={smallButton} onClick={() => setRemoving(null)}>Cancel</button>
            <button type="button" className={cn(primarySmall, "bg-destructive hover:bg-destructive/90")} disabled={!!busy} onClick={() => void confirmRemove()}>
              {busy ? "Removing…" : "Remove"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PasswordDialog
        open={passwordOpen}
        email={email}
        isNew={!!methods && !methods[0]!.connected}
        onClose={() => setPasswordOpen(false)}
        onSaved={async (text) => {
          setPasswordOpen(false)
          setNotice({ tone: "success", text })
          await onChanged()
        }}
      />
    </Card>
  )
}

function MethodRow({ method: m, busy, emailReady, onConnect, onRemove, onPassword }: {
  method: SignInMethod
  busy: boolean
  emailReady: boolean
  onConnect: () => void
  onRemove: () => void
  onPassword: () => void
}) {
  const Mark = m.provider === "email" ? null : PROVIDER_MARK[m.provider]
  const sub =
    m.provider === "email"
      ? m.connected ? "Password set" : emailReady ? "Not set up" : "Add and confirm an email first"
      : m.connected ? (m.email ?? "Connected") : "Not connected"
  const lastOne = m.connected && !m.canRemove
  return (
    <li className="flex flex-wrap items-center gap-3 py-3" data-testid={`method-${m.provider}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-card">
        {Mark ? <Mark /> : <KeyRoundIcon className="size-[18px] text-muted-foreground" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[14px] font-medium">
          {m.label}
          {m.connected && <span className="rounded-full bg-success-soft px-1.5 py-px text-[11px] font-semibold text-success">On</span>}
        </div>
        <div className="truncate text-[12.5px] text-muted-foreground">{sub}</div>
        {lastOne && <div id={`last-${m.provider}`} className="text-[12px] font-medium text-warning">{m.provider === "email" ? "Your only way to sign in" : "Your only way to sign in. Add another to remove it."}</div>}
      </div>
      {m.provider === "email" ? (
        <button type="button" className={smallButton} onClick={onPassword} disabled={!m.connected && !emailReady}>
          {m.connected ? "Change password" : "Set password"}
        </button>
      ) : m.connected ? (
        <button
          type="button"
          className={cn(smallButton, "text-destructive")}
          onClick={onRemove}
          disabled={!m.canRemove || busy}
          title={m.canRemove ? undefined : "Add another way to sign in before removing this one."}
          aria-describedby={lastOne ? `last-${m.provider}` : undefined}
        >
          {busy ? "Removing…" : "Remove"}
        </button>
      ) : (
        <button type="button" className={smallButton} onClick={onConnect} disabled={busy}>
          {busy ? "Opening…" : "Connect"}
        </button>
      )}
    </li>
  )
}

function PasswordDialog({ open, email, isNew, onClose, onSaved }: { open: boolean; email: string | null; isNew: boolean; onClose: () => void; onSaved: (text: string) => Promise<void> }) {
  const [password, setPassword] = React.useState("")
  const [confirm, setConfirm] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => {
    if (!open) return
    /* eslint-disable react-hooks/set-state-in-effect */
    setPassword("")
    setConfirm("")
    setError(null)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (passwordProblems(password, email).length) return setError("Choose a stronger password (see the checklist).")
    if (password !== confirm) return setError("The two passwords don't match.")
    setBusy(true)
    const result = await updatePassword(password)
    setBusy(false)
    if (result.error) return setError(result.error)
    await onSaved(isNew ? "Password set. You can now sign in with your email too." : "Password changed.")
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-card sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="text-[18px]">{isNew ? "Set a password" : "Change password"}</DialogTitle>
          <DialogDescription className="text-[13.5px] leading-relaxed">
            {isNew ? `Then you can also sign in with ${email ?? "your email"} and this password.` : "Other devices stay signed in. Sign them out below if you need to."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-4">
          <Field id="account-new-password" label="New password">
            <PasswordInput id="account-new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} showRules email={email} autoFocus />
          </Field>
          <Field id="account-confirm-password" label="Repeat new password">
            <PasswordInput id="account-confirm-password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          {error && <Banner tone="error">{error}</Banner>}
          <DialogFooter className="gap-2">
            <button type="button" className={smallButton} onClick={onClose}>Cancel</button>
            <button type="submit" className={primarySmall} disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// --- Sessions ------------------------------------------------------------------------------------

function SessionsCard({ onSignedOut }: { onSignedOut: () => void }) {
  const [confirming, setConfirming] = React.useState(false)
  const [busy, setBusy] = React.useState<"local" | "global" | null>(null)

  async function out(scope: "local" | "global") {
    setBusy(scope)
    await signOut(scope)
    onSignedOut()
  }

  return (
    <Card title="Signed-in devices" description="Lost a phone or used a shared computer? Sign out everywhere: every device has to sign in again." icon={<MonitorSmartphoneIcon className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" aria-hidden />}>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={smallButton} onClick={() => void out("local")} disabled={!!busy}>
          <LogOutIcon className="size-4" aria-hidden />
          {busy === "local" ? "Signing out…" : "Sign out"}
        </button>
        <button type="button" className={smallButton} onClick={() => setConfirming(true)} disabled={!!busy}>
          Sign out of all devices
        </button>
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="bg-card sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="text-[18px]">Sign out of all devices?</DialogTitle>
            <DialogDescription className="text-[13.5px] leading-relaxed">You&apos;ll be signed out here too. Every device, including this one, will need to sign in again.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button type="button" className={smallButton} onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className={primarySmall} disabled={!!busy} onClick={() => void out("global")}>{busy === "global" ? "Signing out…" : "Sign out everywhere"}</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

// --- Delete account ------------------------------------------------------------------------------

function DeleteCard({ userId, ensureRecent, onDeleted }: { userId: string; ensureRecent: () => Promise<boolean>; onDeleted: () => void }) {
  const [blocking, setBlocking] = React.useState<string[] | null>(null)
  const [open, setOpen] = React.useState(false)
  const [typed, setTyped] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    let live = true
    void soleOwnedProjects().then((list) => live && setBlocking(list ?? []))
    return () => {
      live = false
    }
  }, [])

  async function start() {
    if (!(await ensureRecent())) return
    setTyped("")
    setError(null)
    setOpen(true)
  }

  async function confirm() {
    setBusy(true)
    const result = await deleteAccount(userId)
    setBusy(false)
    if (result.deleted) return onDeleted()
    if (result.soleOwnerOf.length) {
      setBlocking(result.soleOwnerOf)
      setOpen(false)
      return
    }
    setError(result.error ?? "Your account couldn't be deleted. Try again.")
  }

  const blocked = !!blocking && blocking.length > 0
  return (
    <Card tone="danger" title="Delete account" description="Removes your profile and sign-in methods. Projects you share with others stay with them." icon={<Trash2Icon className="mt-0.5 size-[18px] shrink-0 text-destructive" aria-hidden />}>
      {blocking === null ? (
        <Skeleton className="h-9 w-40" />
      ) : blocked ? (
        <div className="flex flex-col gap-3">
          <Banner tone="info">
            You&apos;re the only owner of {listNames(blocking)}. Make someone else an owner, or delete {blocking.length > 1 ? "those projects" : "that project"} in Project settings first.
          </Banner>
          <button type="button" className={cn(smallButton, "self-start text-destructive")} disabled>Delete account</button>
        </div>
      ) : (
        <button type="button" className={cn(smallButton, "text-destructive")} onClick={() => void start()}>Delete account</button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-card sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="text-[18px]">Delete your account?</DialogTitle>
            <DialogDescription className="text-[13.5px] leading-relaxed">This can&apos;t be undone. Type {DELETE_CONFIRM_WORD} to confirm.</DialogDescription>
          </DialogHeader>
          <TextInput aria-label={`Type ${DELETE_CONFIRM_WORD} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
          {error && <Banner tone="error">{error}</Banner>}
          <DialogFooter className="gap-2">
            <button type="button" className={smallButton} onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className={cn(primarySmall, "bg-destructive hover:bg-destructive/90")} disabled={typed !== DELETE_CONFIRM_WORD || busy} onClick={() => void confirm()}>
              {busy ? "Deleting…" : "Delete account"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function listNames(names: string[]): string {
  const quoted = names.map((n) => `“${n}”`)
  if (quoted.length <= 1) return quoted[0] ?? "a project"
  return `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`
}

