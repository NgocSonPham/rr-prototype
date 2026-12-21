"use client"

// Import: pick or drop one or more files → a modal overlay with the real steps
// (Uploading → Reading → Converting → Ready, polled from the uploads API; files
// are read two at a time) → review the extracted items of every file (select,
// rename, category) → "Add N items to draft". Each item starts in its kind's
// default category (Q&A, Products & prices, Policies, Notes), so nothing has to
// be filed by hand. The same dialog re-opens a past upload from the Uploads history.

import { LoadingState } from "../../../ui/loading-state"
import * as React from "react"
import { AlertCircleIcon, CheckIcon, FileTextIcon, LoaderIcon, UploadIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { SelectMenu } from "@/components/ui/select-menu"
import { cn } from "@/lib/utils"
import { type TestSync, type KnowledgeItem, type PreviewItem, type UploadDetail, type UploadStatus, type UploadSummary } from "@/lib/website-agent/knowledge/types"
import { navigateWebsite } from "../routes"
import { knowledgeApi, KnowledgeRequestError, sendFile, uploadsApi, type KnowledgeScope } from "./api"
import { categoriesApi, type CategoriesData } from "./categories"
import { addRules, addTests, loadRules, removeRules } from "./import-extras"
import type { QaScope } from "@/lib/website-agent/qa/types"
import { BTN, PRIMARY, SECONDARY } from "./knowledge-doc"
import { IMPORT_STEPS, KIND_SINGULAR, categoryNameProblem, formatBytes, importStep, importCategory, importDuplicates, importRemovals, importSummary, pickedBundle, planJobs, plainText, shortDate, type ImportJob as Job } from "./logic"
import type { KnowledgeData } from "./use-knowledge"

export type ImportOpen = { mode: "pick"; files?: File[] } | { mode: "upload"; uploadId: string }

type Saved = { summary: string; created: string[]; ids: string[]; removed: string[] }

type Phase =
  | { kind: "saved"; saved: Saved; counts: TestSync; syncing: boolean }
  | { kind: "pick"; error?: string }
  | { kind: "working"; jobs: Job[] }
  | { kind: "failed"; jobs: Job[] }
  | { kind: "review"; uploads: UploadDetail[]; failed: Job[] }
  | { kind: "loading" }

const POLL_MS = 1200
/** Files read at the same time (each file already runs several model calls at once). */
const FILES_AT_ONCE = 2
const ACCEPT = ".md,.markdown,.txt,.pdf,.docx,.json,application/json,text/markdown,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const retryable = (job: Job) => job.status === "failed" && (!!job.file || (!!job.uploadId && !!job.sent))

export function ImportDialog({ open, scope, qaScope, data, categories, onClose, onAdded, onOpenItem, onBundle }: {
  open: ImportOpen
  scope: KnowledgeScope
  data: KnowledgeData
  categories: CategoriesData
  /** Tests need the website the assistant is connected to. */
  qaScope?: QaScope
  onClose: () => void
  /** A sentence for the toast ("12 items added…") and the new items' ids. */
  onAdded: (summary: string, ids: string[]) => void
  /** Open an item this upload created. */
  onOpenItem: (id: string) => void
  /** Open the bundle import with this .json file. */
  onBundle: (file: File) => void
}) {
  const [phase, setPhase] = React.useState<Phase>(open.mode === "upload" ? { kind: "loading" } : { kind: "pick" })
  const alive = React.useRef(true)
  const run = React.useRef(0)
  const jobsRef = React.useRef<Job[]>([])
  // Set again on mount: React's dev double-mount runs the cleanup once before the real mount.
  React.useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  /** Wait for `process` while polling `get` for the step; resolves with the settled upload (ready or failed). */
  const processUpload = React.useCallback(async (uploadId: string, token: number, onStatus: (status: UploadStatus) => void): Promise<UploadDetail> => {
    let done = false
    const processing = uploadsApi.process(scope, uploadId).finally(() => { done = true })
    void (async () => {
      while (!done && alive.current && run.current === token) {
        await sleep(POLL_MS)
        if (done || run.current !== token) break
        const polled = await uploadsApi.get(scope, uploadId).catch(() => null)
        const status = polled?.upload.status
        if (status && !done && run.current === token && (status === "queued" || status === "reading" || status === "converting")) onStatus(status)
      }
    })()
    try {
      return (await processing).upload
    } catch (failure) {
      // A busy row is still being read by an earlier request: keep polling until it settles.
      if (!(failure instanceof KnowledgeRequestError && failure.code === "upload_busy")) throw failure
      for (let i = 0; i < 60 && run.current === token && alive.current; i++) {
        await sleep(POLL_MS * 2)
        const { upload } = await uploadsApi.get(scope, uploadId).catch(() => ({ upload: null }))
        if (!upload) continue
        if (upload.status === "ready" || upload.status === "failed") return upload
        if (upload.status === "queued" || upload.status === "reading" || upload.status === "converting") onStatus(upload.status)
      }
      throw new Error("The file is still being read. Open it later from Uploads.")
    }
  }, [scope])

  /** Read every waiting file, two at a time, then show what was found. */
  const runJobs = React.useCallback(async (jobs: Job[]) => {
    const token = ++run.current
    jobsRef.current = jobs
    setPhase({ kind: "working", jobs })
    const update = (key: number, patch: Partial<Job>) => {
      jobsRef.current = jobsRef.current.map((job) => job.key === key ? { ...job, ...patch } : job)
      if (run.current === token && alive.current) setPhase({ kind: "working", jobs: jobsRef.current })
    }
    const readOne = async (job: Job) => {
      const fail = (failure: unknown, fallback: string) => update(job.key, { status: "failed", message: failure instanceof Error ? failure.message : fallback })
      let { uploadId } = job
      if (!job.sent) {
        if (!job.file) return
        update(job.key, { status: "uploading", message: undefined })
        try {
          const started = await uploadsApi.start(scope, job.file)
          uploadId = started.upload.id
          update(job.key, { uploadId })
          if (run.current !== token) return
          await sendFile(started.upload_target, job.file)
          update(job.key, { sent: true })
        } catch (failure) {
          return fail(failure, "The file could not be uploaded.")
        }
      }
      if (run.current !== token || !uploadId) return
      update(job.key, { status: "reading", message: undefined })
      try {
        const upload = await processUpload(uploadId, token, (status) => {
          const current = jobsRef.current.find((entry) => entry.key === job.key)
          if (current && importStep(status) > importStep(current.status === "waiting" ? "uploading" : current.status)) update(job.key, { status })
        })
        if (upload.status === "ready") update(job.key, { status: "ready", upload })
        else update(job.key, { status: "failed", message: upload.error_message ?? "The file could not be converted. Try again." })
      } catch (failure) {
        fail(failure, "The import could not be completed.")
      }
    }
    const queue = jobs.filter((job) => job.status === "waiting")
    let next = 0
    await Promise.all(Array.from({ length: Math.min(FILES_AT_ONCE, queue.length) }, async () => {
      while (next < queue.length && run.current === token) await readOne(queue[next++]!)
    }))
    if (run.current !== token || !alive.current) return
    const settled = jobsRef.current
    const ready = settled.flatMap((job) => job.status === "ready" && job.upload ? [job.upload] : [])
    const failed = settled.filter((job) => job.status === "failed")
    setPhase(ready.length ? { kind: "review", uploads: ready, failed } : { kind: "failed", jobs: failed })
  }, [scope, processUpload])

  const start = React.useCallback((files: readonly File[]) => {
    const bundle = pickedBundle(files)
    if (bundle) return "error" in bundle ? setPhase({ kind: "pick", error: bundle.error }) : onBundle(bundle.bundle)
    const plan = planJobs(files)
    if ("error" in plan) return setPhase({ kind: "pick", error: plan.error })
    void runJobs(plan.jobs)
  }, [runJobs, onBundle])

  /** Read the failed files again; the ones that worked keep their result. */
  const retry = () => {
    void runJobs(jobsRef.current.map((job) => retryable(job) ? { ...job, status: "waiting", message: undefined } : job))
  }

  // Open with dropped files, or a past upload from the history.
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dropped files start their upload once, when the dialog opens
    if (open.mode === "pick" && open.files?.length) start(open.files)
    if (open.mode === "upload") {
      const token = ++run.current
      uploadsApi.get(scope, open.uploadId).then(({ upload }) => {
        if (run.current !== token) return
        const job: Job = { key: 0, name: upload.file_name, size: upload.size_bytes, uploadId: upload.id, sent: true, status: upload.status }
        if (upload.status === "failed") {
          jobsRef.current = [{ ...job, message: upload.error_message ?? "The file could not be converted." }]
          setPhase({ kind: "failed", jobs: jobsRef.current })
        } else if (upload.status === "queued" || upload.status === "reading" || upload.status === "converting") {
          void runJobs([{ ...job, status: "waiting" }])
        } else setPhase({ kind: "review", uploads: [upload], failed: [] })
      }).catch((failure) => setPhase({ kind: "failed", jobs: [{ key: 0, name: "", size: 0, status: "failed", message: failure instanceof Error ? failure.message : "The upload could not be opened." }] }))
    }
  // Once per opening.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Cancel: stop waiting now; files still being read are discarded once they settle. */
  const cancel = () => {
    run.current++
    const uploadIds = phase.kind === "working" || phase.kind === "failed" ? jobsRef.current.flatMap((job) => job.uploadId ? [job.uploadId] : []) : []
    for (const uploadId of uploadIds) {
      void (async () => {
        for (let i = 0; i < 40; i++) {
          const result = await uploadsApi.discard(scope, uploadId).then(() => "done", (failure) =>
            failure instanceof KnowledgeRequestError && failure.code === "upload_not_ready" ? "wait" : "done")
          if (result === "done") return
          await sleep(3000)
        }
      })()
    }
    onClose()
  }

  // This step can be retried independently. Never repeat an upload or a draft edit.
  const sync = async (saved: Saved, counts: TestSync = { created: 0, updated: 0, unchanged: 0, review: 0, failed: [] }) => {
    setPhase({ kind: "saved", saved, counts, syncing: true })
    const result = await knowledgeApi.sync(scope, saved.ids, saved.removed).catch(() => ({
      created: 0, updated: 0, unchanged: 0, review: 0, failed: [...saved.ids, ...saved.removed],
    }))
    const failed = new Set(result.failed)
    setPhase({
      kind: "saved", syncing: false,
      saved: { ...saved, ids: saved.ids.filter((id) => failed.has(id)), removed: saved.removed.filter((id) => failed.has(id)) },
      counts: {
        created: counts.created + result.created, updated: counts.updated + result.updated,
        unchanged: counts.unchanged + result.unchanged, review: counts.review + result.review, failed: result.failed,
      },
    })
  }
  const busy = phase.kind === "working"
  const many = (phase.kind === "working" || phase.kind === "failed") && phase.jobs.length > 1
  const title = phase.kind === "saved" ? "Knowledge saved to draft" : phase.kind === "review"
    ? (phase.uploads.every((upload) => upload.status === "ready") ? "Review what was found" : "Imported file")
    : phase.kind === "working" ? (many ? `Importing ${phase.jobs.length} files` : "Importing your file")
      : phase.kind === "failed" ? "The import did not work" : "Import knowledge"
  const reviewing = phase.kind === "review" && phase.uploads.every((upload) => upload.status === "ready")

  return (
    <Dialog open onOpenChange={(next) => {
      if (next) return
      if (busy) cancel()
      else onClose()
    }}>
      <DialogContent
        showCloseButton={false}
        onPointerDownOutside={(event) => { if (busy || phase.kind === "review") event.preventDefault() }}
        className="flex max-h-[min(760px,calc(100dvh-2rem))] w-[calc(100%-1rem)] max-w-[680px] flex-col gap-0 overflow-hidden rounded-2xl bg-card p-0 shadow-[0_24px_48px_rgba(16,24,40,0.28)] sm:max-w-[680px]"
      >
        <div className="shrink-0 border-b px-5 pt-4 pb-3 sm:px-6">
          <DialogTitle className="text-[18px] leading-[26px] font-semibold">{title}</DialogTitle>
          <DialogDescription className="text-[13px] text-muted-foreground">
            {phase.kind === "saved" ? phase.saved.summary : reviewing
              ? "The file is sorted into knowledge, rules and tests, and team notes are left out. Choose what to keep; nothing changes until you add it to the draft."
              : "Your files become knowledge items in the draft. Visitors see them after you publish."}
          </DialogDescription>
        </div>

        {phase.kind === "saved" && (
          <>
            <div role="status" className="space-y-2 px-5 py-5 text-[14px] sm:px-6">
              <p className="font-semibold">{phase.syncing ? "Syncing tests…" : "Knowledge tests"}</p>
              {!phase.syncing && <p>{phase.counts.created} created · {phase.counts.updated} updated · {phase.counts.unchanged} unchanged · {phase.counts.review} need review · {phase.counts.failed.length} failed</p>}
              {!!phase.counts.review && <p>Compare the flagged tests with their Knowledge sources in Test.</p>}
              {!!phase.counts.failed.length && <p>Retry just the failed tests. If the assistant has 300 tests, free up space first.</p>}
              <p className="text-muted-foreground">No tests ran. Nothing was published.</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3 sm:px-6">
              <button type="button" className={cn(BTN, SECONDARY)} onClick={() => onAdded(phase.saved.summary, phase.saved.created)}>Done</button>
              {!!phase.counts.failed.length && <button type="button" className={cn(BTN, SECONDARY)} disabled={phase.syncing} onClick={() => void sync(phase.saved, phase.counts)}>Retry failed tests</button>}
              <button type="button" className={cn(BTN, PRIMARY)} disabled={phase.syncing} onClick={() => { onClose(); navigateWebsite("test") }}>Open Test</button>
            </div>
          </>
        )}
        {phase.kind === "pick" && <PickStep error={phase.error} onFiles={start} onClose={onClose} />}
        {phase.kind === "loading" && <LoadingState label="Loading import" />}
        {phase.kind === "working" && (phase.jobs.length === 1
          ? <ProgressStep file={phase.jobs[0]!} status={phase.jobs[0]!.status === "waiting" ? "uploading" : phase.jobs[0]!.status} onCancel={cancel} />
          : <FilesProgress jobs={phase.jobs} onCancel={cancel} />)}
        {phase.kind === "failed" && (
          <div className="flex flex-col gap-4 px-5 py-6 sm:px-6">
            {phase.jobs.map((job) => (
              <div key={job.key} role="alert" className="flex gap-3 rounded-xl border border-[#F1C9C9] bg-danger-soft px-4 py-3 text-[14px] text-[#8A1C1C]">
                <AlertCircleIcon className="mt-0.5 size-5 shrink-0" aria-hidden />
                <div className="min-w-0">
                  {job.name && <p className="m-0 truncate font-semibold">{job.name}</p>}
                  <p className="m-0">{job.message}</p>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={cancel} className={cn(BTN, SECONDARY)}>{phase.jobs.some((job) => job.uploadId) ? "Discard" : "Close"}</button>
              <button type="button" onClick={() => setPhase({ kind: "pick" })} className={cn(BTN, SECONDARY)}>{many ? "Choose other files" : "Choose another file"}</button>
              {phase.jobs.some(retryable) && <button type="button" onClick={retry} className={cn(BTN, PRIMARY)}>Retry</button>}
            </div>
          </div>
        )}
        {phase.kind === "review" && (phase.uploads.length === 1 && phase.uploads[0]!.status !== "ready"
          ? <ReviewStep key={phase.uploads[0]!.id} upload={phase.uploads[0]!} data={data} onClose={onClose} onOpenItem={onOpenItem} />
          : (
            <PreviewStep uploads={phase.uploads} failed={phase.failed} scope={scope} qaScope={qaScope} data={data} categories={categories}
              onDiscard={() => { for (const upload of phase.uploads) void uploadsApi.discard(scope, upload.id).catch(() => {}); onClose() }}
              onClose={onClose} onAdded={(saved) => saved.ids.length || saved.removed.length ? void sync(saved) : onAdded(saved.summary, saved.created)} />
          ))}
      </DialogContent>
    </Dialog>
  )
}

function PickStep({ error, onFiles, onClose }: { error?: string; onFiles: (files: File[]) => void; onClose: () => void }) {
  const input = React.useRef<HTMLInputElement>(null)
  const [over, setOver] = React.useState(false)
  return (
    <div className="flex flex-col gap-4 px-5 py-5 sm:px-6">
      <div
        onDragOver={(event) => { event.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          const files = Array.from(event.dataTransfer.files)
          if (files.length) onFiles(files)
        }}
        className={cn("flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 text-center",
          over ? "border-primary bg-primary-soft" : "border-border-strong bg-muted/40")}
      >
        <span className="grid size-12 place-items-center rounded-full bg-card text-primary shadow-[0_1px_2px_rgba(16,24,40,0.1)]"><UploadIcon className="size-5" aria-hidden /></span>
        <p className="m-0 text-[15px] font-semibold">Drop files here</p>
        <p className="m-0 text-[13px] text-muted-foreground">Word (.docx), PDF, Markdown (.md), text (.txt) or an agent bundle (.json), up to 10 MB each</p>
        <button type="button" onClick={() => input.current?.click()} className={cn(BTN, PRIMARY, "mt-1")}>Choose files</button>
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden
          onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length) onFiles(files) }} />
      </div>
      {error && <p role="alert" className="m-0 text-[13.5px] text-destructive">{error}</p>}
      <p className="m-0 text-[12.5px] text-muted-foreground">The assistant reads each file, splits it into questions and facts, files them by type and shows you the result before anything is saved. Scanned PDFs (pictures of text) can’t be read yet.</p>
      <div className="flex justify-end"><button type="button" onClick={onClose} className={cn(BTN, SECONDARY)}>Cancel</button></div>
    </div>
  )
}

const STEP_HINT = [
  "Sending the file securely…",
  "Reading the text in your file…",
  "Turning it into questions and facts…",
  "Done",
]

function ProgressStep({ file, status, onCancel }: { file: { name: string; size: number }; status: UploadStatus | "uploading"; onCancel: () => void }) {
  const step = importStep(status)
  const percent = [12, 38, 70, 100][step]
  return (
    <div className="flex flex-col gap-5 px-5 py-6 sm:px-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><FileTextIcon className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[14.5px] font-semibold">{file.name}</p>
          <p className="m-0 text-[12.5px] text-muted-foreground">{formatBytes(file.size)}</p>
        </div>
      </div>
      <div>
        <div role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={IMPORT_STEPS[step]}
          className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${percent}%` }} />
        </div>
        <p role="status" aria-live="polite" className="m-0 mt-2 text-[13.5px] text-muted-foreground">{STEP_HINT[step]}</p>
      </div>
      <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4">
        {IMPORT_STEPS.map((label, index) => (
          <li key={label} aria-current={index === step ? "step" : undefined}
            className={cn("flex h-10 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium",
              index < step ? "border-transparent bg-success-soft text-success" : index === step ? "border-primary bg-primary-soft text-primary" : "text-muted-foreground")}>
            {index < step ? <CheckIcon className="size-4" aria-hidden /> : index === step ? <LoaderIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <span className="grid size-4 place-items-center text-[11px]">{index + 1}</span>}
            {label}
          </li>
        ))}
      </ol>
      <p className="m-0 text-[12.5px] text-muted-foreground">Big files can take up to a minute. You can cancel; nothing is added until you review it.</p>
      <div className="flex justify-end"><button type="button" onClick={onCancel} className={cn(BTN, SECONDARY)}>Cancel</button></div>
    </div>
  )
}

const JOB_LABEL: Record<Job["status"], string> = {
  waiting: "Waiting", uploading: "Uploading", queued: "Reading", reading: "Reading", converting: "Converting",
  ready: "Ready", failed: "Failed", accepted: "Added", discarded: "Discarded",
}

/** Several files: one row each with its own step, and one bar for the whole import. */
function FilesProgress({ jobs, onCancel }: { jobs: Job[]; onCancel: () => void }) {
  const stepOf = (job: Job) => job.status === "waiting" ? 0 : job.status === "failed" ? 3 : importStep(job.status) + 1
  const percent = Math.round((jobs.reduce((sum, job) => sum + stepOf(job), 0) / (jobs.length * 4)) * 100)
  const done = jobs.filter((job) => job.status === "ready" || job.status === "failed").length
  return (
    <div className="flex min-h-0 flex-col gap-4 px-5 py-6 sm:px-6">
      <div>
        <div role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${done} of ${jobs.length} files done`}
          className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${Math.max(percent, 6)}%` }} />
        </div>
        <p role="status" aria-live="polite" className="m-0 mt-2 text-[13.5px] text-muted-foreground">{done} of {jobs.length} files done</p>
      </div>
      <ul className="m-0 min-h-0 list-none overflow-y-auto rounded-xl border p-0 [scrollbar-width:thin]">
        {jobs.map((job) => {
          const working = job.status !== "waiting" && job.status !== "ready" && job.status !== "failed"
          return (
            <li key={job.key} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
              <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium">{job.name}</span>
                {job.status === "failed" && job.message && <span className="block truncate text-[12px] text-destructive">{job.message}</span>}
              </span>
              <span className={cn("flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium",
                job.status === "ready" ? "text-success" : job.status === "failed" ? "text-destructive" : working ? "text-primary" : "text-muted-foreground")}>
                {job.status === "ready" ? <CheckIcon className="size-4" aria-hidden /> : working ? <LoaderIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                {JOB_LABEL[job.status]}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="m-0 text-[12.5px] text-muted-foreground">Big files can take a minute each. You can cancel; nothing is added until you review it.</p>
      <div className="flex justify-end"><button type="button" onClick={onCancel} className={cn(BTN, SECONDARY)}>Cancel</button></div>
    </div>
  )
}

/** A past upload that is no longer waiting for review: what it added, or a read-only list. */
function ReviewStep({ upload, data, onClose, onOpenItem }: {
  upload: UploadDetail
  data: KnowledgeData
  onClose: () => void
  onOpenItem: (id: string) => void
}) {
  const created = upload.status === "accepted"
    ? (data.state?.items ?? []).filter((item) => item.source === `import:${upload.id}`)
    : []
  if (created.length) return <CreatedList upload={upload} created={created} onClose={onClose} onOpenItem={onOpenItem} />
  const when = shortDate(upload.updated_at)
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/40 px-5 py-2.5 text-[13px] sm:px-6">
        <span className="min-w-0 flex-1 truncate font-medium">{upload.file_name}</span>
        <span className="text-muted-foreground">
          {upload.status === "accepted" ? `${upload.items_created} ${upload.items_created === 1 ? "item" : "items"} added to the draft${when ? ` ${when}` : ""}` : "Discarded"}
        </span>
      </div>
      <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 [scrollbar-width:thin]">
        {upload.preview.map((item) => (
          <li key={item.key} className="border-b px-5 py-3 last:border-b-0 sm:px-6">
            <div className="flex items-center gap-2">
              <p className="m-0 min-w-0 flex-1 truncate py-1.5 text-[14px] font-medium">{item.title}</p>
              <span className="shrink-0 rounded-full bg-muted px-2 text-[12px] leading-5 text-muted-foreground">{KIND_SINGULAR[item.kind]}</span>
            </div>
            <p className="m-0 mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{plainText(item.body)}</p>
          </li>
        ))}
        {!upload.preview.length && <li className="px-6 py-10 text-center text-[13.5px] text-muted-foreground">Nothing usable was found in this file.</li>}
      </ul>
      <div className="flex shrink-0 justify-end border-t px-5 py-3 sm:px-6">
        <button type="button" onClick={onClose} className={cn(BTN, SECONDARY)}>Close</button>
      </div>
    </>
  )
}

/** An added upload lists what is in the draft now (the person may have unticked or renamed items). */
function CreatedList({ upload, created, onClose, onOpenItem }: {
  upload: UploadDetail
  created: KnowledgeItem[]
  onClose: () => void
  onOpenItem: (id: string) => void
}) {
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/40 px-5 py-2.5 text-[13px] sm:px-6">
        <span className="min-w-0 flex-1 truncate font-medium">{upload.file_name}</span>
        <span className="text-muted-foreground">{upload.items_created} {upload.items_created === 1 ? "item" : "items"} added to the draft {shortDate(upload.updated_at)}</span>
      </div>
      <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 [scrollbar-width:thin]">
        {created.map((item) => (
          <li key={item.id} className="border-b last:border-b-0">
            <button type="button" onClick={() => onOpenItem(item.id)}
              className="flex w-full flex-col gap-0.5 px-5 py-3 text-left hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-6">
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{item.title}</span>
                <span className="shrink-0 rounded-full bg-muted px-2 text-[12px] leading-5 text-muted-foreground">{KIND_SINGULAR[item.kind]}</span>
              </span>
              <span className="line-clamp-2 text-[12.5px] text-muted-foreground">{plainText(item.body)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex shrink-0 justify-end border-t px-5 py-3 sm:px-6">
        <button type="button" onClick={onClose} className={cn(BTN, SECONDARY)}>Close</button>
      </div>
    </>
  )
}

type Row = { key: string; uploadId: string; fileName: string; item: PreviewItem }
type Use = NonNullable<PreviewItem["use"]>
const partOf = (row: Row): Use => row.item.use ?? "knowledge"

const GROUPS: { use: Use; title: string; hint: string }[] = [
  { use: "unsorted", title: "Needs a look", hint: "The AI could not read these parts. Tick the ones to add as knowledge." },
  { use: "knowledge", title: "Knowledge", hint: "Facts the assistant answers from, filed by type." },
  { use: "rule", title: "Rules", hint: "How the assistant behaves. Added to Knowledge › Rules." },
  { use: "test", title: "Tests", hint: "Questions with the answer expected. Added to the Test tab." },
  { use: "greeting", title: "Opening message", hint: "Shown when a chat starts. Copy it into Settings › Look › Greeting." },
  { use: "skip", title: "Left out", hint: "Notes for your team, not for the assistant. Tick one only if it should be knowledge." },
]

/** The ready uploads' parts in one list, grouped by where they go: knowledge, rules, tests, left out. */
function PreviewStep({ uploads, failed, scope, qaScope, data, categories, onDiscard, onClose, onAdded }: {
  uploads: UploadDetail[]
  failed: Job[]
  scope: KnowledgeScope
  qaScope?: QaScope
  data: KnowledgeData
  categories: CategoriesData
  onDiscard: () => void
  onClose: () => void
  onAdded: (saved: Saved) => void
}) {
  const [rows, setRows] = React.useState<Row[]>(() => uploads.flatMap((upload) =>
    upload.preview.map((item) => ({ key: `${upload.id}/${item.key}`, uploadId: upload.id, fileName: upload.file_name, item }))))
  /** Knowledge the assistant already has: the same text starts unticked; new text updates that item. */
  const [matches] = React.useState(() => importDuplicates(
    rows.filter((row) => partOf(row) === "knowledge").map((row) => ({ key: row.key, title: row.item.title, body: row.item.body })),
    data.state?.items ?? []))
  const [chosen, setChosen] = React.useState<Set<string>>(() => new Set(rows.filter((row) => {
    const use = partOf(row)
    if (use === "skip" || use === "unsorted" || use === "greeting" || (use === "test" && !qaScope)) return false
    const match = matches.get(row.key)
    return !match || match.state === "update"
  }).map((row) => row.key)))
  /** Categories the person picked; every other row follows its kind's default. */
  const [picked, setPicked] = React.useState<Map<string, string | null>>(() => new Map())
  const [adding, setAdding] = React.useState(false)
  const [error, setError] = React.useState("")
  const [showSkipped, setShowSkipped] = React.useState(false)
  /** Steps already done (a later one may fail: a retry does only the rest). */
  const done = React.useRef({ uploads: new Map<string, { id: string; category: string | null; sync: boolean }[]>(), updated: [] as string[], removed: [] as string[], rulesRemoved: -1, rules: -1, tests: -1 })
  /** Earlier uploads, to find what an earlier copy of the same file added. */
  const [history, setHistory] = React.useState<UploadSummary[]>([])
  React.useEffect(() => {
    let live = true
    uploadsApi.list(scope).then(({ uploads: list }) => { if (live) setHistory(list) }, () => {})
    return () => { live = false }
  }, [scope])
  /** "Replace all": every other item and rule goes too (a full pack swap). Off by default. */
  const [replaceAll, setReplaceAll] = React.useState(false)
  const [rules, setRules] = React.useState<{ name: string; title: string; summary: string }[] | null>(null)
  const [rulesError, setRulesError] = React.useState("")
  const switchReplaceAll = (on: boolean) => {
    setReplaceAll(on)
    setRulesError("")
    if (on && !rules) loadRules(scope).then(setRules, (failure) => setRulesError(failure instanceof Error ? failure.message : "The rules could not be loaded."))
  }
  /** Removals the person chose to keep (every removal starts ticked). */
  const [keep, setKeep] = React.useState<Set<string>>(() => new Set())
  const categoryOf = (row: Row) => picked.has(row.key) ? picked.get(row.key)! : importCategory(row.item.kind, categories.categories)
  // A reselected identical match (including a renamed title) still has its original lineage.
  const existingId = (row: Row) => {
    const match = matches.get(row.key)
    return match && "id" in match ? match.id : null
  }
  const selected = rows.filter((row) => chosen.has(row.key) && row.item.title.trim())
  /** A ticked left-out or unread part is added as knowledge. */
  const asKnowledge = (row: Row) => ["knowledge", "skip", "unsorted"].includes(partOf(row))
  const [copied, setCopied] = React.useState("")
  const toggle = (key: string) => setChosen((current) => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const removals = importRemovals({
    current: uploads,
    history,
    items: data.state?.items ?? [],
    kept: new Set([...matches.values()].flatMap((match) => "id" in match ? [match.id] : [])),
    replaceAll,
    rules: rules ?? [],
    newRules: selected.filter((row) => partOf(row) === "rule").map((row) => row.item.title),
  })
  const removing = removals.filter((removal) => !keep.has(removal.key))
  const toggleKeep = (key: string) => setKeep((current) => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const options = [{ value: "", label: "Uncategorized" }, ...categories.categories.map((category) => ({ value: category.id, label: category.name }))]

  const add = async () => {
    setAdding(true)
    setError("")
    const state = done.current
    try {
      // 1. New knowledge, one upload at a time, each with the revision the last one returned.
      let revision = data.revision()
      if (!revision) throw new KnowledgeRequestError("knowledge_failed", "The knowledge is still loading. Try again in a moment.", 0)
      for (const upload of uploads) {
        const mine = selected.filter((row) => row.uploadId === upload.id && asKnowledge(row) && !existingId(row))
        if (!mine.length || state.uploads.has(upload.id)) continue
        let result
        for (let attempt = 0; ; attempt++) {
          try {
            result = await uploadsApi.accept(scope, upload.id, revision, mine.map(({ item }) => ({ kind: item.kind, title: item.title, body: item.body, questions: item.questions, key: item.key })))
            break
          } catch (failure) {
            // Adding is additive: on a conflict, take the fresh draft and add on top of it once more.
            if (attempt === 0 && failure instanceof KnowledgeRequestError && failure.code === "draft_conflict" && failure.state) {
              data.replace(failure.state)
              revision = failure.state.revision
              continue
            }
            throw failure
          }
        }
        revision = result.revision
        state.uploads.set(upload.id, result.created_ids.map((id, index) => {
          const row = mine[index]!
          return { id, category: categoryOf(row), sync: partOf(row) === "knowledge" && matches.get(row.key)?.state !== "repeated" }
        }))
      }
      const created = [...state.uploads.values()].flat()
      // Filing is organisation only: an item that could not be filed is still added, uncategorized.
      await Promise.all(created.flatMap(({ id, category }) => category ? [categoriesApi.file(scope, id, category).catch(() => {})] : []))
      await data.reload()
      // 2. A newer version of an item replaces its text.
      for (const row of selected) {
        const id = existingId(row)
        if (!id || state.updated.includes(id)) continue
        const { kind, title, body, questions } = row.item
        const result = await data.update(id, { kind, title, body, questions })
        // An identical live item can be reselected without creating a draft.
        if (result.draft) state.updated.push(id)
      }
      // 3. What this version takes away (knowledge first: rule writes move the draft's revision).
      for (const removal of removing) {
        if (removal.what !== "knowledge" || state.removed.includes(removal.id)) continue
        await data.remove(removal.id)
        state.removed.push(removal.id)
      }
      if (state.rulesRemoved < 0) state.rulesRemoved = await removeRules(scope, removing.filter((removal) => removal.what === "rule").map((removal) => removal.id))
      // 4. Rules and tests.
      // Tests first: a rule over the limit stops the import, and the tests should not wait on it.
      const tests = selected.filter((row) => partOf(row) === "test")
      if (state.tests < 0) state.tests = qaScope ? await addTests(qaScope, tests.map(({ item }) => ({ question: item.title, answer: item.body }))) : 0
      if (state.rules < 0) state.rules = await addRules(scope, selected.filter((row) => partOf(row) === "rule").map(({ item }) => ({ title: item.title, body: item.body })))
      onAdded({
        summary: importSummary(created.length, state.updated.length, state.rules, state.tests, state.removed.length + state.rulesRemoved),
        created: created.map(({ id }) => id),
        ids: [...created.filter((item) => item.sync).map(({ id }) => id), ...state.updated],
        removed: state.removed,
      })
    } catch (failure) {
      setAdding(false)
      setError(failure instanceof Error ? failure.message : "The items could not be added.")
    }
  }

  const many = uploads.length > 1
  const total = selected.length
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/40 px-5 py-2.5 text-[13px] sm:px-6">
        <span className="min-w-0 flex-1 truncate font-medium">{many ? `${uploads.length} files` : uploads[0]!.file_name}</span>
        <span className="text-muted-foreground">{total} of {rows.length} selected</span>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-muted-foreground">
          <input type="checkbox" checked={replaceAll} disabled={adding} onChange={(event) => switchReplaceAll(event.target.checked)} className="size-4 accent-[#2563EB]" />
          Replace all current knowledge and rules
        </label>
      </div>
      {rulesError && <p role="alert" className="m-0 shrink-0 border-b bg-danger-soft px-5 py-2 text-[12.5px] text-[#8A1C1C] sm:px-6">{rulesError}</p>}
      {failed.length > 0 && (
        <p role="alert" className="m-0 shrink-0 border-b bg-danger-soft px-5 py-2 text-[12.5px] text-[#8A1C1C] sm:px-6">
          {failed.length === 1 ? "1 file was" : `${failed.length} files were`} not read: {failed.map((job) => `${job.name} (${job.message})`).join(", ")}
        </p>
      )}
      {rows.some((row) => partOf(row) === "unsorted") ? (
        <p role="alert" className="m-0 shrink-0 border-b bg-[#FFFBEB] px-5 py-2 text-[12.5px] text-[#7A3A0A] sm:px-6">
          The AI could not read {rows.filter((row) => partOf(row) === "unsorted").length === 1 ? "1 part" : `${rows.filter((row) => partOf(row) === "unsorted").length} parts`}. Nothing from them is ticked: check Needs a look, or discard and upload again.
        </p>
      ) : uploads.some((upload) => upload.converter === "fallback") && (
        <p className="m-0 shrink-0 border-b bg-[#FFFBEB] px-5 py-2 text-[12.5px] text-[#7A3A0A] sm:px-6">
          {many ? "Some files were" : "The file was"} split by headings without the AI, so everything is listed as knowledge. Check the titles.
        </p>
      )}
      <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 [scrollbar-width:thin]">
        {GROUPS.map((group) => {
          const mine = rows.filter((row) => partOf(row) === group.use)
          if (!mine.length) return null
          const allOn = mine.every((row) => chosen.has(row.key))
          const collapsed = group.use === "skip" && !showSkipped
          return (
            <React.Fragment key={group.use}>
              <li className="sticky top-0 z-[1] flex items-center gap-2 border-b bg-card px-5 py-2 sm:px-6">
                <span className="min-w-0 flex-1">
                  <span className="text-[13px] font-semibold">{group.title} <span className="font-normal text-muted-foreground">({mine.length})</span></span>
                  <span className="block truncate text-[12px] text-muted-foreground">
                    {group.use === "test" && !qaScope ? "Connect a website first to add tests." : group.hint}
                  </span>
                </span>
                {group.use === "skip" ? (
                  <button type="button" onClick={() => setShowSkipped(!showSkipped)} aria-expanded={!collapsed}
                    className="min-h-8 shrink-0 rounded-md px-2 text-[12.5px] font-medium text-primary hover:bg-primary-soft">{collapsed ? "Show" : "Hide"}</button>
                ) : (group.use !== "test" || qaScope) && group.use !== "greeting" && (
                  <button type="button" onClick={() => setChosen((current) => {
                    const next = new Set(current)
                    for (const row of mine) if (allOn) next.delete(row.key); else next.add(row.key)
                    return next
                  })} className="min-h-8 shrink-0 rounded-md px-2 text-[12.5px] font-medium text-primary hover:bg-primary-soft">{allOn ? "Select none" : "Select all"}</button>
                )}
              </li>
              {!collapsed && mine.map((row) => {
                const index = rows.indexOf(row)
                const match = matches.get(row.key)
                const disabled = group.use === "test" && !qaScope
                return (
                  <li key={row.key} className="flex items-start gap-3 border-b px-5 py-3 last:border-b-0 sm:px-6">
                    {group.use === "greeting" ? <span className="mt-2.5 size-4 shrink-0" aria-hidden /> : (
                      <input type="checkbox" checked={chosen.has(row.key)} disabled={disabled} onChange={() => toggle(row.key)}
                        aria-label={`Keep “${row.item.title}”`} className="mt-2.5 size-4 shrink-0 accent-[#2563EB]" />
                    )}
                    <div className="min-w-0 flex-1">
                      <input
                        value={row.item.title}
                        onChange={(event) => setRows((current) => current.map((entry, i) => i === index ? { ...entry, item: { ...entry.item, title: event.target.value } } : entry))}
                        aria-label={`Title of item ${index + 1}`}
                        maxLength={200}
                        className={cn("h-9 w-full min-w-0 rounded-lg border border-transparent px-2 -ml-2 text-[14px] font-medium outline-none hover:border-border focus:border-primary",
                          !chosen.has(row.key) && "text-muted-foreground")}
                      />
                      <p className="m-0 mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{group.use === "skip" && row.item.note ? row.item.note : plainText(row.item.body)}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        {group.use === "knowledge" && <span className="rounded-full bg-muted px-2 text-[12px] leading-5 text-muted-foreground">{KIND_SINGULAR[row.item.kind]}</span>}
                        {group.use === "greeting" && (
                          <button type="button" onClick={() => void navigator.clipboard?.writeText(row.item.body).then(() => setCopied(row.key), () => {})}
                            className="min-h-7 rounded-md px-2 text-[12.5px] font-medium text-primary hover:bg-primary-soft">{copied === row.key ? "Copied" : "Copy message"}</button>
                        )}
                        {many && <span className="max-w-[200px] truncate rounded-full bg-muted px-2 text-[12px] leading-5 text-muted-foreground">{row.fileName}</span>}
                        {match && (
                          <span className={cn("rounded-full px-2 text-[12px] leading-5", match.state === "update" ? "bg-primary-soft text-primary" : "bg-[#FFF4E5] text-[#7A3A0A]")}>
                            {match.state === "update" ? "Updates an existing item" : match.state === "same" ? "Already in knowledge" : "Repeated in these files"}
                          </span>
                        )}
                        {asKnowledge(row) && (group.use === "knowledge" || chosen.has(row.key)) && !existingId(row) && (
                          <SelectMenu
                            label={`Category of item ${index + 1}`}
                            value={categoryOf(row) ?? ""}
                            options={options}
                            onChange={(value) => setPicked((current) => new Map(current).set(row.key, value || null))}
                            disabled={adding}
                            className="h-7 max-w-[200px] text-[12.5px]"
                            createNoun="category"
                            onCreate={async (name) => (await categories.create(name)).id}
                            createProblem={(name) => categoryNameProblem(name, categories.categories)}
                          />
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </React.Fragment>
          )
        })}
        {removals.length > 0 && (
          <>
            <li className="sticky top-0 z-[1] flex items-center gap-2 border-b bg-card px-5 py-2 sm:px-6">
              <span className="min-w-0 flex-1">
                <span className="text-[13px] font-semibold">Removed in this version <span className="font-normal text-muted-foreground">({removals.length})</span></span>
                <span className="block truncate text-[12px] text-muted-foreground">
                  {replaceAll ? "Everything else the assistant has now. Ticked ones are removed from the draft." : "From an earlier copy of this file, not in this one. Ticked ones are removed from the draft."}
                </span>
              </span>
              <button type="button" onClick={() => setKeep(removing.length ? new Set(removals.map((removal) => removal.key)) : new Set())}
                className="min-h-8 shrink-0 rounded-md px-2 text-[12.5px] font-medium text-primary hover:bg-primary-soft">{removing.length ? "Keep all" : "Remove all"}</button>
            </li>
            {removals.map((removal) => (
              <li key={removal.key} className="flex items-start gap-3 border-b px-5 py-3 last:border-b-0 sm:px-6">
                <input type="checkbox" checked={!keep.has(removal.key)} disabled={adding} onChange={() => toggleKeep(removal.key)}
                  aria-label={`Remove “${removal.title}”`} className="mt-1 size-4 shrink-0 accent-[#2563EB]" />
                <div className="min-w-0 flex-1">
                  <p className={cn("m-0 truncate text-[14px] font-medium", !keep.has(removal.key) && "text-muted-foreground line-through")}>{removal.title}</p>
                  <p className="m-0 mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{plainText(removal.body)}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-muted px-2 text-[12px] leading-5 text-muted-foreground">{removal.what === "rule" ? "Rule" : "Knowledge"}</span>
                    {removal.from && <span className="max-w-[240px] truncate rounded-full bg-muted px-2 text-[12px] leading-5 text-muted-foreground">{removal.from}</span>}
                  </div>
                </div>
              </li>
            ))}
          </>
        )}
        {!rows.length && <li className="px-6 py-10 text-center text-[13.5px] text-muted-foreground">Nothing usable was found in {many ? "these files" : "this file"}.</li>}
      </ul>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3 sm:px-6">
        {error && <p role="alert" className="m-0 mr-auto text-[13px] text-destructive">{error}</p>}
        <button type="button" onClick={onDiscard} disabled={adding} className={cn(BTN, SECONDARY)}>Discard</button>
        <button type="button" onClick={onClose} disabled={adding} className={cn(BTN, SECONDARY)}>Decide later</button>
        <button type="button" onClick={() => void add()} disabled={adding || (!total && !removing.length) || (replaceAll && !rules)} className={cn(BTN, PRIMARY)}>
          {adding ? "Saving…" : removing.length ? `Add ${total}, remove ${removing.length}` : `Add ${total} to draft`}
        </button>
      </div>
    </>
  )
}
