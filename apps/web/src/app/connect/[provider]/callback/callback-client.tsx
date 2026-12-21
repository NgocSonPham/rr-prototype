"use client"

import * as React from "react"
import { Loader2Icon } from "lucide-react"
import { isConnectProvider, PROVIDERS_INFO } from "@/lib/connect/catalog"
import { finishConnect } from "@/lib/connect/client"

/** Posts the provider's code + state to the server, then returns to Connections with the result. */
export function CallbackClient({ provider }: { provider: string }) {
  const started = React.useRef(false)
  React.useEffect(() => {
    if (started.current) return
    started.current = true
    const back = (params: Record<string, string>, returnTo?: string) => {
      if (params.connect_error === "not_signed_in") return window.location.replace("/sign-in?next=/onboarding")
      const q = new URLSearchParams(params)
      window.location.replace(returnTo === "onboarding" ? `/onboarding?step=connect&${q}` : `/?${q}#connections`)
    }
    if (!isConnectProvider(provider)) return back({ connect_error: "server" })
    const q = new URLSearchParams(window.location.search)
    // Drop the code from the address bar and history right away.
    window.history.replaceState(null, "", window.location.pathname)
    void finishConnect(provider, { code: q.get("code"), state: q.get("state"), error: q.get("error") }).then((r) =>
      r.ok ? back({ connected: provider }, r.return_to) : back({ connect_error: r.error, provider }, r.return_to),
    )
  }, [provider])
  const name = isConnectProvider(provider) ? PROVIDERS_INFO[provider].name : "the platform"
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <Loader2Icon className="mx-auto size-6 animate-spin text-muted-foreground" />
        <p className="mt-3 text-[15px] font-medium">Finishing the {name} connection…</p>
        <p className="mt-1 text-[13px] text-muted-foreground">You will be back on Connections in a moment.</p>
      </div>
    </div>
  )
}
