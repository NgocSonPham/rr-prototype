"use client"

import * as React from "react"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import { refreshWebsiteAgent } from "@/lib/data/website-agents"
import { readSelectedWebsiteSite, rememberWebsiteSite } from "@/lib/data/website-site"
import { bindWebsite, listUnboundWidgets, readActiveWorkspaceId, WebsiteRequestError, type WidgetOption } from "@/lib/data/website-create"
import { exactWidgetOrigins } from "@/lib/widget-security/origins"
import { getClient } from "@/lib/data/client"
import type { BindConflictCandidate, BindConflictNotice } from "@/lib/website-agent/bind/notice"
import { normalizeOrigin } from "@/lib/website-agent/bind/origins"
import type { WebsiteRoute } from "../routes"
import { Btn } from "../ui"

/**
 * The Website tab before the assistant has a website: the customer enters
 * their address and presses Add website. This can happen before the first
 * publish: the chat starts off and only answers from a published version, so
 * adding the address first lets them practise and run tests on the draft.
 */
export function WebsiteBindScreen({ data, go, conflict, onConflict }: {
  data: WebsiteAgentData
  go: (r: WebsiteRoute) => void
  /** The losing-bind notice for this exact agent, owned by the parent view. */
  conflict: BindConflictNotice | null
  onConflict: (candidate: BindConflictCandidate) => void
}) {
  const scope = data.live?.scope
  const [widgets, setWidgets] = React.useState<WidgetOption[]>([])
  const [choice, setChoice] = React.useState<string>("new")
  const [origins, setOrigins] = React.useState<string[]>([])
  const [draft, setDraft] = React.useState("")
  const [error, setError] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [requestId, setRequestId] = React.useState(() => crypto.randomUUID())
  const inFlight = React.useRef(false)
  const chosenLabel = choice === "new"
    ? origins[0] ? new URL(origins[0]).host : "the new website"
    : widgets.find((widget) => widget.id === choice)?.name ?? "the chosen website"

  // A changed target is a new deliberate request. Keeping the id across a
  // failed or lost attempt lets the server return the first accepted binding.
  const resetRequest = () => setRequestId(crypto.randomUUID())

  React.useEffect(() => {
    const client = getClient()
    if (!client || !scope) return
    let alive = true
    void listUnboundWidgets(client, scope.workspaceId).then(
      (rows) => { if (alive) setWidgets(rows) },
      // Websites added earlier are optional: without them, a new one is created.
      () => {},
    )
    return () => {
      alive = false
    }
  }, [scope])

  /** The typed address added to the list, or null (with the reason shown) when it is not an address. */
  const takeDraft = (): string[] | null => {
    if (!draft.trim()) return origins
    const origin = normalizeOrigin(draft)
    if (!origin) {
      setError("Enter a website address like https://example.com.")
      return null
    }
    const next = origins.includes(origin) ? origins : [...origins, origin]
    setOrigins(next)
    setDraft("")
    if (next !== origins) resetRequest()
    return next
  }

  const add = () => {
    if (takeDraft()) setError("")
  }

  const bind = async () => {
    if (inFlight.current || !scope) return
    const client = getClient()
    if (!client) {
      setError("Adding a website needs the signed-in app.")
      return
    }
    const list = takeDraft()
    if (!list) return
    if (!list.length) {
      setError("Enter your website address.")
      return
    }
    inFlight.current = true
    setSaving(true)
    setError("")
    try {
      // The signed active project decides where this lands, not the screen
      // that was rendered before another tab switched project.
      const active = await readActiveWorkspaceId(client)
      if (active !== scope.workspaceId) {
        setError("You switched project in another tab. Reopen this assistant and try again.")
        return
      }
      const bound = await bindWebsite(client, {
        workspaceId: scope.workspaceId,
        requestId,
        agentId: scope.agentId,
        widgetId: choice === "new" ? null : choice,
        // A new website is named after its address.
        name: choice === "new" ? new URL(list[0]!).host : "",
        origins: list,
      })
      // Show the site this request actually bound, not whichever site sorts
      // first for the agent.
      rememberWebsiteSite(scope.workspaceId, scope.agentId, bound.id)
      await refreshWebsiteAgent()
    } catch (caught) {
      if (caught instanceof WebsiteRequestError && caught.code === "initial_binding_exists") {
        // Another submission already connected this agent's one site. The
        // notice is owned by the parent view, so it survives the store refresh
        // that later replaces this form with the connected site.
        const retained = await readSelectedWebsiteSite(client, scope.workspaceId, scope.agentId).catch(() => null)
        const [origin] = retained
          ? exactWidgetOrigins(retained.allowed_patterns ?? [], retained.allowed_origins ?? [])
          : []
        onConflict({
          retainedSiteId: retained?.id ?? "",
          retainedName: retained?.name || "the connected website",
          retainedOrigin: origin ?? "",
          rejectedLabel: chosenLabel,
        })
      } else {
        setError(caught instanceof Error ? caught.message : "The website could not be added.")
      }
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto bg-background p-3 md:p-4">
    <form noValidate onSubmit={(event) => { event.preventDefault(); void bind() }}
      className="mx-auto flex w-full max-w-[640px] flex-col gap-4 rounded-xl border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[18px] font-semibold">Add your website</h2>
        <p className="m-0 text-[13.5px] text-muted-foreground">
          Then you can try your assistant in a practice chat. Nothing shows on your site until you publish and turn the chat on.
        </p>
      </div>

      {widgets.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="bind-site" className="text-[13.5px] font-medium">Website</label>
          <select id="bind-site" value={choice} onChange={(event) => { setChoice(event.target.value); resetRequest() }}
            className="h-10 rounded-[10px] border border-border-strong bg-card px-3 text-[14px] text-foreground outline-none focus:border-primary">
            <option value="new">A new website</option>
            {widgets.map((widget) => <option key={widget.id} value={widget.id}>{widget.name}</option>)}
          </select>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="bind-address" className="text-[13.5px] font-medium">Your website address</label>
        {origins.length > 0 && (
          <ul aria-label="Website addresses" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {origins.map((origin) => (
              <li key={origin} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted py-1 pr-1 pl-2 text-[13px]">
                <span className="truncate">{origin}</span>
                <button type="button" aria-label={`Remove ${origin}`}
                  onClick={() => { setOrigins(origins.filter((value) => value !== origin)); resetRequest(); setError("") }}
                  className="grid size-6 place-items-center rounded text-faint hover:text-foreground">×</button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <input id="bind-address" value={draft} inputMode="url" autoComplete="url"
            onChange={(event) => { setDraft(event.target.value); if (error) setError("") }}
            placeholder={origins.length ? "Another address (optional)" : "https://example.com"}
            aria-invalid={!!error} aria-describedby="bind-help bind-error"
            className="h-10 min-w-0 flex-1 rounded-[10px] border border-border-strong bg-card px-3 text-[14px] text-foreground outline-none placeholder:text-faint focus:border-primary aria-[invalid=true]:border-destructive" />
          <Btn variant="secondary" className="h-10 px-3" onClick={add} disabled={!draft.trim()}>Add another</Btn>
        </div>
        <p id="bind-help" className="m-0 text-[12.5px] text-muted-foreground">
          Enter the address where the chat should appear, like https://example.com. If your site also opens with www, add that address too.
        </p>
      </div>

      <p id="bind-error" role={error ? "alert" : undefined} className="-mt-2 m-0 min-h-5 text-[13px] text-destructive">{error}</p>

      <div className="-mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Btn variant="secondary" className="h-10 px-4" onClick={() => go("home")}>Cancel</Btn>
        <Btn type="submit" className="h-10 px-4" disabled={saving || (!origins.length && !draft.trim()) || !!conflict}>{saving ? "Adding…" : "Add website"}</Btn>
      </div>
    </form>
    </div>
  )
}
