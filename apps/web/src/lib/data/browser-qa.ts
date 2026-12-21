"use client"

import * as React from "react"
import type { Row } from "@rr/db"
import { CAMPAIGN_FILES_BUCKET } from "./campaigns-files"
import { getClient } from "./client"
import { subscribeToTable } from "./realtime"

const STEP_IDS = ["load", "console", "form", "submit"] as const

export type BrowserStepId = typeof STEP_IDS[number]

export type BrowserStep = {
  id: BrowserStepId
  status: "passed" | "failed" | "skipped"
  detail: string
  fileId: string | null
}

type BrowserRun = {
  id: string
  workspaceId: string
  campaignId: string | null
  url: string
  status: "passed" | "failed"
  viewports: { width: 390 | 1440; steps: BrowserStep[] }[]
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function parseStep(value: unknown): BrowserStep | null {
  const { id, status, detail, fileId } = record(value)
  const stepId = STEP_IDS.find((candidate) => candidate === id)
  if (!stepId || (status !== "passed" && status !== "failed" && status !== "skipped") ||
      typeof detail !== "string" || (typeof fileId !== "string" && fileId !== null)) return null
  return { id: stepId, status, detail, fileId }
}

function parseRun(row: Row<"activity_events">): BrowserRun | null {
  const { runId, url, status, viewports } = record(record(row.artifact).browser_check)
  if (typeof runId !== "string" || typeof url !== "string" ||
      (status !== "passed" && status !== "failed") || !Array.isArray(viewports)) return null
  const parsed = viewports.flatMap<BrowserRun["viewports"][number]>((viewport: unknown) => {
    const { width, steps } = record(viewport)
    if ((width !== 390 && width !== 1440) || !Array.isArray(steps)) return []
    const parsedSteps: (BrowserStep | null)[] = steps.map(parseStep)
    if (!parsedSteps.every((step): step is BrowserStep => step !== null)) return []
    return [{ width, steps: parsedSteps }]
  })
  if (!parsed.length) return null
  return { id: runId, workspaceId: row.workspace_id, campaignId: row.campaign_id, url, status, viewports: parsed }
}

type BrowserQaState = { run: BrowserRun | null; loading: boolean; error?: string }

export function useBrowserQa(): BrowserQaState {
  const client = getClient()
  const [state, setState] = React.useState<BrowserQaState>({ run: null, loading: Boolean(client) })

  React.useEffect(() => {
    if (!client) return
    let active = true
    let request = 0
    const refresh = async () => {
      const sequence = ++request
      const { data, error } = await client
        .from("activity_events")
        .select("*")
        .eq("actor", "inky")
        .eq("kind", "tool")
        .contains("artifact", { tool: "browser.check" })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (!active || sequence !== request) return
      const run = data ? parseRun(data) : null
      const detail = record(data?.artifact).result_summary
      setState({
        run,
        loading: false,
        error: error ? "Could not load Browser QA results." : data && !run && typeof detail === "string" ? detail : undefined,
      })
    }
    const unsubscribe = subscribeToTable(client, "activity_events", (_event, row) => {
      if (record(row.artifact).tool === "browser.check") void refresh()
    }, (status) => {
      if (status === "SUBSCRIBED") void refresh()
    }, "actor=eq.inky")
    void refresh()
    return () => {
      active = false
      unsubscribe()
    }
  }, [client])

  return state
}

export function useBrowserScreenshot(run: BrowserRun | null, fileId: string | null) {
  const workspaceId = run?.workspaceId
  const campaignId = run?.campaignId
  const [image, setImage] = React.useState<{ fileId: string; url?: string; error?: string }>()
  React.useEffect(() => {
    const client = getClient()
    if (!client || !fileId || !workspaceId || !campaignId) return
    let active = true
    let objectUrl: string | undefined
    const load = async () => {
      const { data: file, error } = await client
        .from("files").select("path")
        .eq("id", fileId).eq("workspace_id", workspaceId).eq("campaign_id", campaignId)
        .eq("kind", "browser-qa").eq("mime_type", "image/png").maybeSingle()
      if (error || !file) throw new Error("Screenshot record is unavailable.")
      if (!active) return
      const { data, error: downloadError } = await client.storage.from(CAMPAIGN_FILES_BUCKET).download(file.path)
      if (downloadError || !data) throw new Error("Screenshot could not be loaded.")
      if (!active) return
      objectUrl = URL.createObjectURL(data)
      setImage({ fileId, url: objectUrl })
    }
    void load().catch((error: Error) => {
      if (active) setImage({ fileId, error: error.message })
    })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [fileId, workspaceId, campaignId])
  return fileId && image?.fileId === fileId ? image : undefined
}
