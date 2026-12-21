"use client"

import * as React from "react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { qaRequest } from "@/lib/data/website-agent-qa"
import { confirmVersion, VersionRequestError, type VersionSelection, type WebsiteAgentData } from "@/lib/data/website-agents"
import { qaOutcome } from "@/lib/website-agent/qa/outcomes"
import { QA_CHECKS, type QaCatalog, type QaRun, type QaScope, type QaVersion } from "@/lib/website-agent/qa/types"
import { canEditContent } from "@/lib/project-settings"
import { Btn, Card, Pill } from "./ui"
import { websiteHash } from "./routes"

/** Versions: one row per version, with publish and roll back. */
export function VersionsScreen({ data, onConfirm, tryDraft, tryBusy, onTryDraft }: {
  data: WebsiteAgentData
  onConfirm: (version: string, opener: HTMLButtonElement) => void
  tryDraft?: QaVersion | null
  tryBusy: boolean
  onTryDraft: (version: QaVersion, opener: HTMLButtonElement) => void
}) {
  const editable = canEditContent(data.role)
  const columns = cn("grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 px-3.5", data.live
    ? "@min-[650px]:grid-cols-[44px_96px_minmax(0,1fr)_110px_132px]"
    : "@min-[650px]:grid-cols-[44px_96px_minmax(0,1fr)_54px_110px_132px]")

  return (
    <>
      {data.demo && !data.versions.rows.length && <p>No versions yet.</p>}
      <Card className="@container gap-0 overflow-hidden p-0">
        <div className={cn(columns, "hidden border-b bg-background py-2.5 text-[11.5px] text-faint @min-[650px]:grid")}>
          <span>Ver.</span><span>State</span><span>Changes</span>
          {!data.live && <span>QA</span>}
          <span>Published</span><span />
        </div>
        {data.versions.rows.map((row) => {
          const version = data.live?.versions[row.version]
          const exactDraft = data.demo && tryDraft && row.version === `v${tryDraft.number}` ? tryDraft
            : tryDraft && version?.action === "publish" && version.versionId === tryDraft.id
            && version.draftRevision === tryDraft.revision ? tryDraft : null
          return (
          <div key={row.version} className={cn(columns, "grid border-b py-3 text-[13px] last:border-b-0")}>
            <span className="font-semibold">{row.version}</span>
            <span><Pill tone={row.tone}>{row.state}</Pill></span>
            <span className="col-span-2 min-w-0 wrap-anywhere @min-[650px]:col-span-1">
              <span className="block">{row.changes}</span>
              <span className="block text-[11.5px] text-faint">{row.bundle}</span>
            </span>
            {!data.live && <span className="col-span-2 font-semibold @min-[650px]:col-span-1">{row.qa}</span>}
            <span className="col-span-2 text-[12.5px] wrap-anywhere text-muted-foreground empty:hidden @min-[650px]:col-span-1 @min-[650px]:empty:block">
              {row.publishedBy}
              {row.publishedAt && <span className="block text-faint">{row.publishedAt}</span>}
            </span>
            <span className="col-span-2 flex flex-wrap items-center gap-1.5 empty:hidden @min-[650px]:col-span-1 @min-[650px]:justify-end">
              {editable && row.action === "publish" && (
                <Btn disabled={!!data.live && !data.live.versions[row.version]} onClick={(event) => onConfirm(row.version, event.currentTarget)} className="h-7 px-3 text-[12.5px]">Publish…</Btn>
              )}
              {editable && row.action === "rollback" && (
                <Btn variant="secondary" disabled={!!data.live && !data.live.versions[row.version]} onClick={(event) => onConfirm(row.version, event.currentTarget)} className="h-7 px-3 text-[12.5px]">Roll back…</Btn>
              )}
              {data.live?.versions[row.version]?.action === "publish" && (
                <a href={websiteHash("sync")} className="rounded-sm px-1 text-[12.5px] text-primary hover:underline focus-visible:outline-2">Compare draft</a>
              )}
              {exactDraft && <Btn variant="secondary" className="h-7 px-3 text-[12.5px]" disabled={tryBusy}
                onClick={(event) => onTryDraft(exactDraft, event.currentTarget)}>Try draft</Btn>}
            </span>
          </div>
          )
        })}
      </Card>
      <div className="text-[12px] text-faint">{data.versions.note}</div>
      {data.live?.site && <a href={websiteHash("tests")} className="w-fit rounded-sm text-[12.5px] text-primary underline focus-visible:outline-2">Open QA reports</a>}
    </>
  )
}

/** The Publish dialog from Publish.html, over the Versions screen. */
export function PublishDialog({ data, selection, onClose, onRestoreFocus, onCompare, onOpenQa }: {
  data: WebsiteAgentData
  selection?: VersionSelection
  onClose: () => void
  onRestoreFocus: () => void
  onCompare: () => void
  onOpenQa: (id: string) => void
}) {
  // Keep the exact version and revision the operator saw when opening the dialog.
  const [target] = React.useState(selection)
  const scope = data.live?.scope
  const p = data.publish
  const version = target?.version ?? p.version
  const rollback = target?.action === "rollback"
  const action = rollback ? "Roll back to" : "Publish"
  const domain = p.domain ? ` ${rollback ? "on" : "to"} ${p.domain}` : ""
  const title = version ? `${action} ${version}${domain}?` : "No draft to publish"
  const [reason, setReason] = React.useState(p.reason)
  const [liveNow, setLiveNow] = React.useState(true)
  const [publishAnyway, setPublishAnyway] = React.useState(!scope)
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState("")
  const [conflict, setConflict] = React.useState(false)
  const cancel = React.useRef<HTMLButtonElement>(null)

  const submit = async () => {
    if (!scope) return onClose()
    if (!target || pending || conflict) return
    setPending(true)
    setError("")
    try {
      await confirmVersion(scope, target, liveNow, !rollback && publishAnyway, rollback ? "" : reason)
      onClose()
    } catch (error) {
      const message = error instanceof Error ? error.message : "The version change failed."
      setError(message)
      setConflict(error instanceof VersionRequestError && error.code === "version_conflict")
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose() }}>
      <DialogContent
        aria-modal="true"
        showCloseButton={false}
        onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus() }}
        onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }}
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => { if (pending) event.preventDefault() }}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-3.5 overflow-y-auto overscroll-contain rounded-[14px] bg-card p-5 shadow-[0_20px_50px_rgba(0,0,0,0.2)] sm:max-w-[480px] motion-reduce:animate-none"
      >
        <div className="flex items-center">
          <DialogTitle className="flex-1 text-[16px] leading-snug">{title}</DialogTitle>
          <button type="button" disabled={pending} onClick={onClose} aria-label="Close" className="rounded-sm text-faint hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">✕</button>
        </div>
        <DialogDescription className="text-[13px] leading-[1.55]">{target
          ? rollback
            ? `${version} will replace ${target.liveVersion || "the current version"}${domain}. Visitors will use it from their next message.`
            : `Visitors will use ${version} from their next message when you make it live.`
          : scope ? "Sync a draft first, then open this confirmation from Versions." : p.body}</DialogDescription>
        {((!scope && version) || (target && !rollback)) && <><div className="rounded-[10px] border text-[13px]">
          <div className="flex justify-between border-b px-3 py-2">
            <span>{target ? target.liveVersion ? `Changes since ${target.liveVersion}` : "Changes in this version" : "Changes since v3"}</span>
            {target ? <button type="button" onClick={onCompare} disabled={pending} className="text-primary">{target.changes} · Compare</button>
              : <span className="text-primary">{p.changes}</span>}
          </div>
          {data.live?.site && target ? <PublishQaEvidence
            scope={{ ...data.live.scope, widgetId: data.live.site.id }} target={target} onOpen={onOpenQa} disabled={pending} />
            : !scope && <>
              <div className="flex justify-between border-b px-3 py-2">
                <span>QA score</span>
                <span className="font-semibold">{p.qa}</span>
              </div>
              <div className="flex justify-between rounded-b-[10px] bg-danger-soft px-3 py-2 text-destructive">
                <span>{p.blocking}</span>
                <span className="underline underline-offset-2">See test</span>
              </div>
            </>}
        </div>
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" disabled={pending} checked={liveNow} onChange={(e) => setLiveNow(e.target.checked)} className="mt-[3px]" />
          <span>Make live now{p.domain ? ` on ${p.domain}` : ""}. Untick to publish only and switch later.</span>
        </label>
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" disabled={pending} checked={publishAnyway} onChange={(e) => setPublishAnyway(e.target.checked)} className="mt-[3px]" />
          <span>Publish anyway. Only agent owners can do this, and the reason is saved in the version history.</span>
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          <span>Publish reason</span>
          <textarea
            disabled={pending}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="min-h-[44px] resize-y rounded-[10px] border border-border-strong px-2.5 py-2 text-[13px] outline-none focus-visible:outline-2 focus-visible:outline-primary"
          />
        </label></>}
        {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Btn ref={cancel} variant="secondary" disabled={pending} onClick={onClose}>Cancel</Btn>
          <Btn onClick={submit} aria-disabled={pending || undefined} disabled={!version || conflict || (!!scope && (!target || (!rollback && publishAnyway && !reason.trim())))} className="aria-disabled:opacity-50">
            {pending ? "Saving…" : <>{action} {version}</>}
          </Btn>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function PublishQaEvidence({ scope, target, onOpen, disabled }: {
  scope: QaScope
  target: VersionSelection
  onOpen: (id: string) => void
  disabled: boolean
}) {
  const [evidence, setEvidence] = React.useState<QaRun | "unavailable" | null>()
  const { workspaceId, agentId, widgetId } = scope
  const { versionId, draftRevision } = target
  React.useEffect(() => {
    let stopped = false
    const requestScope = { workspaceId, agentId, widgetId }
    async function read() {
      try {
        const { runs } = await qaRequest<QaCatalog>(requestScope, "list")
        const match = runs.find(({ version }) => version.id === versionId && version.revision === draftRevision)
        if (stopped) return
        const run = match ? await qaRequest<QaRun>(requestScope, "open", { runId: match.id }) : null
        if (!stopped) setEvidence(run)
      } catch {
        if (!stopped) setEvidence("unavailable")
      }
    }
    void read()
    return () => { stopped = true }
  }, [workspaceId, agentId, widgetId, versionId, draftRevision])

  const run = evidence && evidence !== "unavailable" ? evidence : null
  return <div className="space-y-1 px-3 py-2">
    <div className="flex flex-wrap justify-between gap-1">
      <span>QA evidence</span>
      {run
        ? <button type="button" disabled={disabled} className="text-primary underline disabled:opacity-50" onClick={() => onOpen(run.id)}>Open saved run</button>
        : <span className="text-muted-foreground">{evidence === undefined ? "Loading…" : evidence === "unavailable" ? "Unavailable" : "No saved run for this revision"}</span>}
    </div>
    {run && <ul className="space-y-1 text-[12px] text-muted-foreground">
      {run.checks.map((check) => {
        const outcomes = run.turns.map((turn) => qaOutcome(check, turn))
        const passed = outcomes.filter((outcome) => outcome === "pass").length
        const tested = outcomes.filter((outcome) => outcome !== "skipped").length
        return <li key={check} className="flex justify-between gap-2">
          <span>{QA_CHECKS[check]}</span>
          <span>{tested ? `${passed}/${tested} passed` : "No applicable turns"}</span>
        </li>
      })}
    </ul>}
  </div>
}
