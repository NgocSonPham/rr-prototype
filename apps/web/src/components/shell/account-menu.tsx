"use client"

// Release shell: who is signed in, their Account link and Sign out. Account
// itself (profile, sign-in methods) is built by the auth package; its link is
// ACCOUNT_HREF in lib/release.ts.

import * as React from "react"
import { useRouter } from "next/navigation"
import { LogOutIcon, SettingsIcon, UserRoundIcon } from "lucide-react"
import { signOut, useSession } from "@/lib/auth"
import { IS_MOCK } from "@/lib/data/client"
import { ACCOUNT_HREF } from "@/lib/release"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { AccountAvatar } from "@/components/auth/account-avatar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

/** Two letters for the avatar from an email ("sonny.pham@…" → "SP"). */
export function emailInitials(email: string | undefined): string {
  const local = (email ?? "").split("@")[0] ?? ""
  const parts = local.split(/[._\-+]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : local.slice(0, 2)
  return letters.toUpperCase() || "ME"
}

export function useSignOut() {
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)
  const run = React.useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      await signOut()
    } finally {
      if (!IS_MOCK) router.replace("/sign-in")
    }
  }, [busy, router])
  return { busy, signOut: run }
}

export function Avatar({ email, className }: { email?: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-[11px] font-semibold text-white", className)}>
      {emailInitials(email)}
    </span>
  )
}

/** The avatar in the top bar: Account, Project settings, Sign out. */
export function AccountMenu() {
  const session = useSession()
  const { setView } = useStore()
  const out = useSignOut()
  const email = IS_MOCK ? "demo@workoptional.ai" : session.email
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button aria-label="Your account" data-testid="account-menu" className="grid size-11 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <AccountAvatar />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <span className="block text-[11.5px] text-faint">Signed in as</span>
          <span className="block truncate text-[13px] font-medium">{email || "…"}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {/* Account slot: the auth package's profile screen. */}
        <DropdownMenuItem asChild className="min-h-10 gap-2">
          <a href={ACCOUNT_HREF} data-testid="account-link"><UserRoundIcon className="size-4" /> Account</a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setView("project-settings")} className="min-h-10 gap-2">
          <SettingsIcon className="size-4" /> Project settings
        </DropdownMenuItem>
        {!IS_MOCK && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void out.signOut()} disabled={out.busy} className="min-h-10 gap-2" data-testid="sign-out">
              <LogOutIcon className="size-4" /> {out.busy ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
