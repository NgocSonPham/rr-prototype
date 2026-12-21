"use client"

import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import Image from "next/image"
import { CheckCircle2Icon, AlertTriangleIcon, PlayIcon, MonitorIcon, SmartphoneIcon } from "lucide-react"
import { AgentAvatar } from "@/components/agent"
import { type BrowserStepId, useBrowserQa, useBrowserScreenshot } from "@/lib/data/browser-qa"
import { cn } from "@/lib/utils"

const LABELS: Record<BrowserStepId, string> = {
  load: "Page loads",
  console: "No console errors",
  form: "Sign-up form exists",
  submit: "Test sign-up reaches /api/leads",
}

export function BrowserView() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1200px] px-4 py-6 md:px-6">
        <h1 className="text-xl font-semibold">Browser QA</h1>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">Inky checks the landing page and tests the sign-up form in a headless browser.</p>
        <div className="mt-5"><BrowserViewport /></div>
      </div>
    </div>
  )
}

export function BrowserViewport({ compact }: { compact?: boolean }) {
  const { run, loading, error } = useBrowserQa()
  const [width, setWidth] = React.useState<390 | 1440>(390)
  const [selection, setSelection] = React.useState<{ runId: string; step: BrowserStepId }>()
  const queueHint = React.useId()
  const steps = run?.viewports.find((viewport) => viewport.width === width)?.steps ?? []
  const selected =
    (selection?.runId === run?.id && steps.find((step) => step.id === selection?.step && step.fileId)) ||
    steps.find((step) => step.status === "failed" && step.fileId) ||
    [...steps].reverse().find((step) => step.fileId)
  const fileId = selected?.fileId ?? null
  const image = useBrowserScreenshot(run, fileId)

  return (
    <div className={cn("grid min-w-0 gap-4", !compact && "lg:grid-cols-[minmax(0,1fr)_340px]")}>
      <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-2 border-b bg-muted px-3 py-2">
          <span aria-hidden className="flex shrink-0 gap-1"><span className="size-2.5 rounded-full bg-[#ff5f57]" /><span className="size-2.5 rounded-full bg-[#febc2e]" /><span className="size-2.5 rounded-full bg-[#28c840]" /></span>
          <span className="min-w-0 flex-1 truncate rounded-md bg-card px-2 py-1 font-mono text-[12px] text-muted-foreground" title={run?.url}>{run?.url ?? "Landing page"}</span>
          <button type="button" aria-label="Desktop" aria-pressed={width === 1440} onClick={() => setWidth(1440)} className={cn("grid size-7 shrink-0 place-items-center rounded", width === 1440 && "bg-card")}><MonitorIcon className="size-3.5" /></button>
          <button type="button" aria-label="Phone" aria-pressed={width === 390} onClick={() => setWidth(390)} className={cn("grid size-7 shrink-0 place-items-center rounded", width === 390 && "bg-card")}><SmartphoneIcon className="size-3.5" /></button>
        </div>
        <div className="grid min-h-48 place-items-center bg-[#eceae6] p-4">
          {image?.url ? (
            <div
              tabIndex={0}
              aria-label="Browser screenshot preview"
              className={cn(
                "max-h-[320px] max-w-full overflow-auto rounded-lg shadow-lg",
                width === 390 ? "w-[260px]" : "w-full max-w-[640px]",
              )}
            >
              <Image
                unoptimized
                src={image.url}
                alt={`${width === 390 ? "Phone" : "Desktop"} screenshot for ${selected ? LABELS[selected.id] : "Browser QA"}`}
                width={width}
                height={width === 390 ? 844 : 900}
                className="h-auto w-full"
              />
            </div>
          ) : <p className="text-center text-[13px] text-[#46433f]">{image?.error ?? (loading || fileId ? <LoadingState label="Loading screenshot" /> : "No screenshot for this view yet.")}</p>}
        </div>
      </div>
      <div className="self-start rounded-xl border bg-card">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <AgentAvatar id="inky" size={20} state="idle" />
          <span className="text-[13px] font-semibold">Inky · task T6</span>
          <button type="button" disabled aria-describedby={queueHint} className="ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[12px] disabled:opacity-60"><PlayIcon className="size-3" />Run check</button>
        </div>
        {steps.length > 0 ? (
          <ol className="flex flex-col gap-1 p-2">
            {steps.map((step) => (
              <li key={step.id}>
                <button
                  type="button"
                  disabled={!step.fileId}
                  aria-pressed={selected?.id === step.id}
                  onClick={() => run && setSelection({ runId: run.id, step: step.id })}
                  className={cn("flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-[13px] enabled:hover:bg-muted", selected?.id === step.id && "bg-muted")}
                >
                  {step.status === "passed" ? <CheckCircle2Icon aria-label="Passed" className="mt-0.5 size-4 shrink-0 text-success" /> :
                    step.status === "failed" ? <AlertTriangleIcon aria-label="Failed" className="mt-0.5 size-4 shrink-0 text-warning" /> :
                      <span aria-label="Skipped" className="mt-1.5 size-2 shrink-0 rounded-full bg-border" />}
                  <span className="min-w-0">
                    <span className="block font-medium">{LABELS[step.id]}</span>
                    <span className="block break-words text-[12px] text-muted-foreground">{step.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        ) : <p className="break-words px-3 pt-3 text-[13px] text-muted-foreground">{error ?? (loading ? <LoadingState label="Loading Browser QA results" /> : "Inky has no Browser QA results yet.")}</p>}
        <p id={queueHint} className="px-3 pb-3 pt-2 text-[12px] text-muted-foreground">Checks appear here after Inky runs them in a task.</p>
      </div>
    </div>
  )
}
