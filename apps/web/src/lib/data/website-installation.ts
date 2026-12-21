"use client"

import * as React from "react"
import type { InstallationObservation } from "@/lib/website-agent/installation"
import { getClient } from "./client"
import type { SiteRow } from "./website-site"

export type InstallationState = InstallationObservation | { status: "loading" | "unavailable" | "origin-needed" }

export function useInstallationObservation(site: SiteRow | null | undefined, origin: string | undefined) {
  const workspaceId = site?.workspace_id
  const agentId = site?.agent_id ?? undefined
  const widgetId = site?.id
  const [revision, setRevision] = React.useState(0)
  const [result, setResult] = React.useState<{ key: string; observation: InstallationState }>()
  const key = workspaceId && agentId && widgetId && origin ? `${workspaceId}/${agentId}/${widgetId}/${origin}/${revision}` : undefined

  React.useEffect(() => {
    if (!key || !workspaceId || !agentId || !widgetId || !origin) return
    const controller = new AbortController()
    // Send the agent and widget the portal is showing; the route re-checks both
    // against the signed active workspace.
    const body = JSON.stringify({ workspaceId, agentId, widgetId, origin })

    async function read() {
      const client = getClient()
      const session = (await client?.auth.getSession())?.data.session
      if (!session || controller.signal.aborted) throw new Error("Installation session unavailable")
      const response = await fetch("/api/website-agent/installation", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` },
        body,
        signal: controller.signal,
      })
      if (!response.ok) throw new Error("Installation read failed")
      return await response.json() as InstallationObservation
    }

    void read().then(
      (observation) => { if (!controller.signal.aborted) setResult({ key, observation }) },
      () => { if (!controller.signal.aborted) setResult({ key, observation: { status: "unavailable" } }) },
    )
    return () => controller.abort()
  }, [key, workspaceId, agentId, widgetId, origin])

  const observation: InstallationState = !site ? { status: "unavailable" }
    : !key ? { status: "origin-needed" }
      : result?.key === key ? result.observation : { status: "loading" }
  return { observation, refresh: () => setRevision((current) => current + 1) }
}
