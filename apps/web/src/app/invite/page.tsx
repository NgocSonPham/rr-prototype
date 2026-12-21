"use client"

// /invite#<token>: join a project from an owner's invite link. The token is in
// the URL fragment (never sent to a server log); it is kept in this browser
// only until the invite is accepted, so signing in or signing up first works.

import * as React from "react"
import { IS_RELEASE } from "@/lib/release"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CheckIcon, MailIcon, UsersIcon } from "lucide-react"
import { signOut, useSession } from "@/lib/auth"
import { IS_MOCK } from "@/lib/data/client"
import { acceptInvite } from "@/lib/data/project-settings"
import { readInviteToken } from "@/lib/project-settings"

const TOKEN_KEY = "rr_invite_token"

type Phase = { kind: "ready" } | { kind: "busy" } | { kind: "joined"; projectName: string } | { kind: "error"; text: string }

export default function InvitePage() {
  const router = useRouter()
  const session = useSession()
  const [token, setToken] = React.useState<string | null | undefined>(undefined)
  const [phase, setPhase] = React.useState<Phase>({ kind: "ready" })

  React.useEffect(() => {
    const read = () => {
      let found = readInviteToken(window.location.hash)
      try {
        if (found) window.localStorage.setItem(TOKEN_KEY, found)
        else found = readInviteToken(window.localStorage.getItem(TOKEN_KEY) ?? "")
      } catch {
        // private mode: the token stays in memory for this page
      }
      // Drop the token from the address bar and history.
      if (window.location.hash) window.history.replaceState(null, "", "/invite")
      setToken(found)
      setPhase({ kind: "ready" })
    }
    read()
    window.addEventListener("hashchange", read)
    return () => window.removeEventListener("hashchange", read)
  }, [])

  const accept = async () => {
    if (!token) return
    setPhase({ kind: "busy" })
    const r = await acceptInvite(token)
    if (!r.ok) return setPhase({ kind: "error", text: r.error })
    try {
      window.localStorage.removeItem(TOKEN_KEY)
    } catch {
      // nothing stored
    }
    setPhase({ kind: "joined", projectName: r.projectName })
  }

  const signedOut = !IS_MOCK && !session.loading && !session.signedIn
  const loading = token === undefined || (!IS_MOCK && session.loading)

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <section className="w-full max-w-[440px] rounded-xl border bg-card p-6 sm:p-8" data-testid="invite">
        <span className="mb-4 grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
          {phase.kind === "joined" ? <CheckIcon className="size-6" /> : <UsersIcon className="size-6" />}
        </span>
        {loading ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <span className="block h-6 w-2/3 animate-pulse rounded-md bg-muted" />
            <span className="block h-4 w-full animate-pulse rounded-md bg-muted" />
            <span className="mt-3 block h-12 w-full animate-pulse rounded-[10px] bg-muted" />
          </div>
        ) : !token ? (
          <>
            <h1 className="m-0 text-[20px] font-semibold">This invite link is incomplete</h1>
            <p className="m-0 mt-2 text-[14px] text-muted-foreground">Open the full link from your invite, or ask the project owner to send a new one.</p>
            <Link href="/" className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-[10px] border px-4 text-[14px] font-medium hover:bg-accent">Go to the app</Link>
          </>
        ) : phase.kind === "joined" ? (
          <>
            <h1 className="m-0 text-[20px] font-semibold">You joined {phase.projectName}</h1>
            <p className="m-0 mt-2 text-[14px] text-muted-foreground">It is now your open project.</p>
            <button onClick={() => router.push("/#website-agents")} className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-[10px] bg-primary px-4 text-[14.5px] font-medium text-white hover:bg-primary-hover">Open the project</button>
          </>
        ) : signedOut ? (
          <>
            <h1 className="m-0 text-[20px] font-semibold">You&apos;re invited to a project</h1>
            <p className="m-0 mt-2 text-[14px] text-muted-foreground">{IS_RELEASE ? "Sign in" : "Sign in, or create an account,"} with the email address the invite was sent to. You&apos;ll come back here to join.</p>
            <button onClick={() => router.push("/sign-in?next=/invite")} className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-[10px] bg-primary px-4 text-[14.5px] font-medium text-white hover:bg-primary-hover">Sign in to accept</button>
          </>
        ) : (
          <>
            <h1 className="m-0 text-[20px] font-semibold">Join the project</h1>
            <p className="m-0 mt-2 text-[14px] text-muted-foreground">
              You&apos;re signed in as <b className="font-medium text-foreground">{session.email ?? "your account"}</b>. The invite only works for the address it was sent to.
            </p>
            {phase.kind === "error" && <p role="alert" className="m-0 mt-3 rounded-lg bg-danger-soft px-3 py-2.5 text-[13.5px] text-destructive">{phase.text}</p>}
            <button onClick={() => void accept()} disabled={phase.kind === "busy"} className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-[10px] bg-primary px-4 text-[14.5px] font-medium text-white hover:bg-primary-hover disabled:opacity-50" data-testid="invite-accept">
              {phase.kind === "busy" ? "Joining…" : "Accept invitation"}
            </button>
            {phase.kind === "error" && (
              <button onClick={() => void signOut().then(() => router.push("/sign-in?next=/invite"))} className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[14px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground">
                <MailIcon className="size-4" /> Use another email address
              </button>
            )}
          </>
        )}
      </section>
    </main>
  )
}
