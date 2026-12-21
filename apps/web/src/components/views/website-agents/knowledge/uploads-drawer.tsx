"use client"

// Uploads history: every imported file with its size, when, who, status and
// the items it created. A row re-opens that upload's result.

import * as React from "react"
import { ChevronRightIcon, FileTextIcon } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import type { UploadStatus, UploadSummary } from "@/lib/website-agent/knowledge/types"
import { SkeletonList } from "../shell/skeleton"
import { uploadsApi, type KnowledgeScope } from "./api"
import { UPLOAD_STATUS_LABEL, formatBytes, shortDate } from "./logic"

const STATUS_TONE: Record<UploadStatus, string> = {
  queued: "bg-primary-soft text-primary",
  reading: "bg-primary-soft text-primary",
  converting: "bg-primary-soft text-primary",
  ready: "bg-[#FEF3C7] text-[#8A3B0B]",
  failed: "bg-danger-soft text-[#9B1C1C]",
  accepted: "bg-success-soft text-success",
  discarded: "bg-muted text-muted-foreground",
}

function clock(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
}

export function UploadsDrawer({ scope, onClose, onOpenUpload, onImport, canWrite }: {
  scope: KnowledgeScope
  onClose: () => void
  onOpenUpload: (upload: UploadSummary) => void
  onImport: () => void
  canWrite: boolean
}) {
  const [uploads, setUploads] = React.useState<UploadSummary[] | null>(null)
  const [error, setError] = React.useState("")
  const load = React.useCallback(() => uploadsApi.list(scope).then(
    ({ uploads }) => { setError(""); setUploads(uploads) },
    (failure) => setError(failure instanceof Error ? failure.message : "The uploads could not be loaded."),
  ), [scope])
  React.useEffect(() => { void load() }, [load])

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[440px]">
        <div className="shrink-0 border-b px-5 pt-4 pb-3 pr-12">
          <SheetTitle className="text-[17px] font-semibold">Uploads</SheetTitle>
          <SheetDescription className="text-[13px] text-muted-foreground">Files imported into this assistant’s knowledge. Open one to see or finish its result.</SheetDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
          {error ? (
            <div role="alert" className="flex flex-col items-start gap-2 p-5 text-[13.5px]">
              <p className="m-0 text-destructive">{error}</p>
              <button type="button" onClick={() => void load()} className="min-h-10 rounded-lg border px-3 font-medium hover:bg-accent">Try again</button>
            </div>
          ) : !uploads ? (
            <div role="status" aria-label="Loading uploads" className="px-5"><SkeletonList rows={6} rowHeight={72} /></div>
          ) : !uploads.length ? (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <p className="m-0 text-[15px] font-semibold">No uploads yet</p>
              <p className="m-0 text-[13.5px] text-muted-foreground">Import a Word file, PDF or text file and the assistant turns it into knowledge you can review.</p>
              {canWrite && <button type="button" onClick={onImport} className="min-h-11 rounded-[10px] bg-primary px-4 text-[14px] font-medium text-white hover:bg-primary-hover">Import a file</button>}
            </div>
          ) : (
            <ul className="m-0 list-none p-0">
              {uploads.map((upload) => {
                const when = shortDate(upload.created_at)
                const items = upload.status === "accepted" ? upload.items_created : upload.item_count
                return (
                  <li key={upload.id} className="border-b">
                    <button type="button" onClick={() => onOpenUpload(upload)}
                      className="flex min-h-[72px] w-full items-center gap-3 px-5 py-3 text-left hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><FileTextIcon className="size-4" aria-hidden /></span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-[14px] font-medium">{upload.file_name}</span>
                        <span className="truncate text-[12px] text-muted-foreground">
                          {formatBytes(upload.size_bytes)} · {when}{when === "today" || when === "yesterday" ? ` ${clock(upload.created_at)}` : ""}{upload.created_by ? ` · ${upload.created_by}` : ""}
                        </span>
                        <span className="flex items-center gap-2 text-[12px]">
                          <span className={cn("rounded-full px-2 leading-5 font-medium", STATUS_TONE[upload.status])}>{UPLOAD_STATUS_LABEL[upload.status]}</span>
                          {upload.status === "failed"
                            ? <span className="truncate text-muted-foreground">{upload.error_message}</span>
                            : items > 0 && <span className="text-muted-foreground">{items} {items === 1 ? "item" : "items"}{upload.status === "accepted" ? " created" : " found"}</span>}
                        </span>
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 text-faint" aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
