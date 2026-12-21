"use client"

// Add lead (one email, optional name) and Import CSV (header row with an email
// column; preview, batches with progress, then a summary). The parent mounts a
// dialog while it is open, so each opening starts empty.

import * as React from "react"
import { FileUpIcon, Loader2Icon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { chunks, cleanLeadEmail, IMPORT_BATCH_SIZE, readLeadCsv, type LeadCsv } from "@/lib/data/lead-import"
import { Btn, TextInput } from "../website-agents/ui"
import { saveLeads } from "./use-leads"

export function AddLeadDialog({ open, onOpenChange, workspaceId, onAdded }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  onAdded: (id: string | null) => void
}) {
  const [email, setEmail] = React.useState("")
  const [name, setName] = React.useState("")
  const [error, setError] = React.useState<string>()
  const [busy, setBusy] = React.useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const clean = cleanLeadEmail(email)
    if (!clean) { setError("Enter a valid email address, like alex@example.com."); return }
    setBusy(true)
    setError(undefined)
    try {
      const result = await saveLeads(workspaceId, [{ email: clean, name: name.trim().slice(0, 120) }], "Manual")
      if (result.duplicates) { setError(`${clean} is already a lead in this project.`); return }
      onAdded(result.firstId)
      onOpenChange(false)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The lead could not be saved. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Add lead</DialogTitle>
            <DialogDescription>Add one person by email. They start as New.</DialogDescription>
          </DialogHeader>
          <label className="grid gap-1.5 text-[13px] font-medium">
            Email
            <TextInput type="email" autoFocus required value={email} onChange={(event) => setEmail(event.target.value)}
              placeholder="alex@example.com" aria-invalid={Boolean(error)} aria-describedby="add-lead-error" className="h-10 text-[14px]" />
          </label>
          <label className="grid gap-1.5 text-[13px] font-medium">
            <span>Name <span className="font-normal text-muted-foreground">(optional)</span></span>
            <TextInput value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Alex Doe" className="h-10 text-[14px]" />
          </label>
          <p id="add-lead-error" role={error ? "alert" : undefined} className="m-0 min-h-5 text-[12.5px] text-destructive">{error}</p>
          <DialogFooter>
            <Btn variant="secondary" onClick={() => onOpenChange(false)} className="h-9">Cancel</Btn>
            <Btn type="submit" disabled={busy} className="h-9">
              {busy && <Loader2Icon className="size-4 animate-spin" aria-hidden />}Add lead
            </Btn>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type ImportState =
  | { step: "pick"; error?: string }
  | { step: "preview"; file: string; csv: LeadCsv }
  | { step: "saving"; done: number; total: number }
  | { step: "done"; added: number; duplicates: number; invalid: number; error?: string }

export function ImportLeadsDialog({ open, onOpenChange, workspaceId, onImported }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  onImported: () => void
}) {
  const [state, setState] = React.useState<ImportState>({ step: "pick" })
  const input = React.useRef<HTMLInputElement>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    if (file.size > 5_000_000) { setState({ step: "pick", error: "The file is larger than 5 MB." }); return }
    const csv = readLeadCsv(await file.text())
    if (csv.error) { setState({ step: "pick", error: csv.error }); return }
    if (!csv.rows.length) { setState({ step: "pick", error: "No row has a valid email address." }); return }
    setState({ step: "preview", file: file.name, csv })
  }

  async function run(csv: LeadCsv) {
    const batches = chunks(csv.rows, IMPORT_BATCH_SIZE)
    const totals = { added: 0, duplicates: csv.duplicates, invalid: csv.invalid }
    setState({ step: "saving", done: 0, total: csv.rows.length })
    let error: string | undefined
    for (const [index, batch] of batches.entries()) {
      try {
        const result = await saveLeads(workspaceId, batch, "Import")
        totals.added += result.added
        totals.duplicates += result.duplicates
        totals.invalid += result.invalid
      } catch (caught) {
        error = `${caught instanceof Error ? caught.message : "A batch failed."} ${csv.rows.length - index * IMPORT_BATCH_SIZE} rows were not imported.`
        break
      }
      setState({ step: "saving", done: Math.min(csv.rows.length, (index + 1) * IMPORT_BATCH_SIZE), total: csv.rows.length })
    }
    setState({ step: "done", ...totals, error })
    onImported()
  }

  const busy = state.step === "saving"
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next) }}>
      <DialogContent className="sm:max-w-[460px]" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Import leads</DialogTitle>
          <DialogDescription>A CSV file with a header row. An <b>email</b> column is required; <b>name</b> is optional. Emails already in the project are skipped.</DialogDescription>
        </DialogHeader>

        {state.step === "pick" && (
          <div className="grid gap-2">
            <button type="button" onClick={() => input.current?.click()}
              className="flex h-28 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong bg-card text-[13.5px] hover:border-primary focus-visible:outline-2 focus-visible:outline-primary">
              <FileUpIcon className="size-5 text-primary" aria-hidden />
              <span className="font-medium">Choose a CSV file</span>
              <span className="text-[12px] text-muted-foreground">Up to 10,000 rows</span>
            </button>
            <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" aria-label="CSV file" data-testid="lead-csv"
              onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = "" }} />
            {state.error && <p role="alert" className="m-0 text-[12.5px] text-destructive">{state.error}</p>}
          </div>
        )}

        {state.step === "preview" && (
          <div className="grid gap-3 text-[13.5px]">
            <p className="m-0 truncate text-muted-foreground">{state.file}</p>
            <Summary rows={[
              ["Ready to import", state.csv.rows.length],
              ["Repeated in the file", state.csv.duplicates],
              ["Without a valid email", state.csv.invalid],
            ]} />
          </div>
        )}

        {state.step === "saving" && (
          <div className="grid gap-2 text-[13.5px]" role="status">
            <Progress value={(state.done / Math.max(1, state.total)) * 100} aria-label="Import progress" />
            <p className="m-0 text-muted-foreground">Importing {state.done.toLocaleString("en-US")} of {state.total.toLocaleString("en-US")}…</p>
          </div>
        )}

        {state.step === "done" && (
          <div className="grid gap-3 text-[13.5px]" role="status">
            <Summary rows={[
              ["Added", state.added],
              ["Skipped: already a lead or repeated", state.duplicates],
              ["Skipped: no valid email", state.invalid],
            ]} />
            {state.error && <p role="alert" className="m-0 text-[12.5px] text-destructive">{state.error}</p>}
          </div>
        )}

        <DialogFooter>
          {state.step === "preview" && <>
            <Btn variant="secondary" onClick={() => setState({ step: "pick" })} className="h-9">Choose another file</Btn>
            <Btn onClick={() => void run(state.csv)} className="h-9">Import {state.csv.rows.length.toLocaleString("en-US")} leads</Btn>
          </>}
          {state.step === "done" && <Btn onClick={() => onOpenChange(false)} className="h-9">Done</Btn>}
          {state.step === "pick" && <Btn variant="secondary" onClick={() => onOpenChange(false)} className="h-9">Cancel</Btn>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Summary({ rows }: { rows: [string, number][] }) {
  return (
    <dl className="m-0 divide-y rounded-xl border bg-card">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="m-0 font-semibold tabular-nums">{value.toLocaleString("en-US")}</dd>
        </div>
      ))}
    </dl>
  )
}
