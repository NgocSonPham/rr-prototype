"use client"

// The signed-in person's photo or initials, used by the shell to open Account.

import { useSession } from "@/lib/auth"
import { initialsOf } from "@/lib/auth-rules"
import { IS_MOCK } from "@/lib/data/client"
import { cn } from "@/lib/utils"

/** Name and photo from the session (mock mode keeps the prototype's person). */
export function useAccountIdentity(): { name: string; email: string | null; avatar: string | null; initials: string } {
  const { user } = useSession()
  if (IS_MOCK || !user) return { name: IS_MOCK ? "Sonny Pham" : "", email: null, avatar: null, initials: IS_MOCK ? "SP" : "" }
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string; avatar_url?: string; picture?: string }
  const name = meta.full_name || meta.name || user.email || ""
  return { name, email: user.email ?? null, avatar: meta.avatar_url ?? meta.picture ?? null, initials: initialsOf(meta.full_name || meta.name, user.email) }
}

export function AccountAvatar({ className }: { className?: string }) {
  const me = useAccountIdentity()
  if (me.avatar)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={me.avatar} alt="" referrerPolicy="no-referrer" className={cn("size-8 shrink-0 rounded-full object-cover", className)} />
  return <span className={cn("grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-[11px] font-semibold text-white", className)}>{me.initials}</span>
}

/** The bottom of the open side nav: who is signed in; opens Account. */
export function AccountFooter({ subtitle, active, onOpen }: { subtitle: string; active: boolean; onOpen: () => void }) {
  const me = useAccountIdentity()
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "page" : undefined}
      title="Account"
      className={cn("flex w-full shrink-0 items-center gap-2.5 border-t px-4 py-3 text-left transition-colors hover:bg-accent", active && "bg-accent")}
    >
      <AccountAvatar />
      <span className="min-w-0 text-[13px] leading-tight">
        <span className="block truncate font-semibold">{me.name || "Account"}</span>
        <span className="block truncate text-faint">{subtitle}</span>
      </span>
    </button>
  )
}
