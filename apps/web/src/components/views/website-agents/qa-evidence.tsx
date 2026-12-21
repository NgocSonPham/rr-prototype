"use client"

import { LoadingState } from "../../ui/loading-state"
import * as React from "react"
import { qaRequest } from "@/lib/data/website-agent-qa"
import { QA_ERRORS, type QaScope, type QaSource, type QaTurn, type QaVersion } from "@/lib/website-agent/qa/types"
import { renderMarkdown } from "@/widget/markdown.js"
import { Pill } from "./ui"

export function versionLabel(version: QaVersion) {
  return `v${version.number} ${version.target}`
}

export function TurnEvidence({ scope, runId, turn, name, retry, labels }: {
  scope: QaScope
  runId: string
  turn: QaTurn
  name: string
  retry?: () => void
  labels?: { sources: string; retry: string }
}) {
  const result = turn.result
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col items-end gap-[3px]">
        <span className="text-[11px] text-faint">You</span>
        <p className="max-w-[90%] rounded-xl border bg-card px-[11px] py-2 text-[13px] wrap-anywhere">{turn.question}</p>
      </div>
      {result.kind === "error" ? (
        <div className="flex flex-col items-start gap-1">
          <p className="text-[13px] text-destructive">{QA_ERRORS[result.code]}</p>
          {retry && <button type="button" className="text-[13px] font-medium text-primary underline" onClick={retry}>{labels?.retry ?? "Retry"}</button>}
        </div>
      ) : (
        <div className="flex flex-col items-start gap-[3px]">
          <span className="text-[11px] text-faint">{name}</span>
          {/* The widget renderer escapes reply text and validates link destinations. */}
          <div className="max-w-[90%] space-y-2 rounded-xl bg-primary-soft px-[11px] py-2 text-[13px] wrap-anywhere [&_a]:text-primary [&_a]:underline [&_ul]:list-disc [&_ul]:pl-4"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(result.text) }} />
          <div className="flex flex-wrap items-center gap-1.5">
            {result.blocked === "no_source" && <Pill>No matching source</Pill>}
            {result.blocked === "checks_failed" && <Pill tone="bad">Checks failed</Pill>}
            {result.retried && <Pill>Retried after checks</Pill>}
            {result.action === "handoff" && <Pill>Handoff preview</Pill>}
            {(result.offerEmail || result.blocked === "no_source") && <Pill>Contact request</Pill>}
            {result.action === "decline" && <Pill>Declined</Pill>}
          </div>
          {result.sources.length > 0 && <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] text-muted-foreground">{labels?.sources ?? "Sources:"}</span>
            {result.sources.map((source) => <SourceLink key={source.id} scope={scope} runId={runId} turnId={turn.id} source={source} />)}
          </div>}
        </div>
      )}
    </div>
  )
}

function SourceLink({ scope, runId, turnId, source }: { scope: QaScope; runId: string; turnId: string; source: QaSource }) {
  const id = React.useId()
  const [detail, setDetail] = React.useState<{ body: string | null }>()
  const [open, setOpen] = React.useState(false)
  const [error, setError] = React.useState("")
  const [pending, setPending] = React.useState(false)

  async function toggle() {
    setOpen(!open)
    if (open || detail || pending) return
    setError("")
    setPending(true)
    try {
      setDetail(await qaRequest<{ body: string | null }>(scope, "source", { runId, turnId, sourceId: source.id }))
    } catch (error) {
      setError(error instanceof Error ? error.message : "Source unavailable.")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="max-w-full">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={toggle}
        className="max-w-full rounded-md border bg-card px-1.5 py-0.5 text-left text-[11.5px] wrap-anywhere text-primary underline">
        {source.title}
      </button>
      {open && <div id={id} className="my-1 max-h-52 overflow-y-auto rounded-lg border bg-card p-2">
        {pending && <LoadingState label="Loading source" size="compact" />}
        {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
        {detail && <p className="text-[12px] wrap-anywhere whitespace-pre-wrap">{detail.body ?? "The original source is unavailable."}</p>}
      </div>}
    </div>
  )
}
