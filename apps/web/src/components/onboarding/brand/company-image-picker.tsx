import { LoadingState } from "../../ui/loading-state"
import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { assetRequest } from "@/lib/data/assets"
import { sizeLabel, type Asset, type Scope } from "@/lib/assets"

type Page = { items: Asset[]; more: boolean }

export function CompanyImagePicker({
  company, user, selected, onClose, onChoose, logo,
}: {
  company: string
  user: string
  selected: (string | undefined)[]
  onClose: () => void
  onChoose: (file: File, id: string) => Promise<void>
  logo: boolean
}) {
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(0)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<Page>()
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    const timer = setTimeout(async () => {
      const scope: Scope = { company, user, project: null, library: "company" }
      try {
        const data = await assetRequest<Page>(scope, "list", { query, page, brandImages: true })
        if (!current) return
        const ids = data.items.map(item => item.id)
        const signed = ids.length
          ? await assetRequest<{ urls: Record<string,string> }>(scope, "sign", { ids })
          : { urls: {} }
        if (current) {
          setUrls(signed.urls)
          setResult(data)
        }
      } catch {
        if (current) setError("Couldn’t open Company Assets. Check your connection and access.")
      }
    }, query ? 250 : 0)
    return () => { current = false; clearTimeout(timer) }
  }, [company, user, query, page, retry])

  function reset(next: number) {
    setError("")
    setResult(undefined)
    setPage(next)
  }

  async function choose(item: Asset) {
    setBusy(true)
    try {
      const response = await fetch(urls[item.id])
      if (!response.ok) throw Error()
      await onChoose(new File([await response.blob()], item.name, { type: item.mime }), item.id)
      onClose()
    } catch {
      setError("This image could not be opened. Refresh the library or choose another file.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent className="flex max-h-[88dvh] flex-col gap-4 sm:max-w-2xl">
        <DialogTitle>{logo ? "Choose a logo" : "Choose a brand image"}</DialogTitle>
        <p className="text-sm text-muted-foreground">Company Assets · PNG, JPEG or WebP up to 5 MB. Choose an image to reuse the original.</p>
        <input type="search" aria-label="Search company images" className="rounded-lg border px-3 py-2 text-sm"
          value={query} placeholder="Search by name or tag" disabled={busy}
          onChange={e => { setQuery(e.target.value); reset(0) }} />
        {error && <div role="alert" className="text-sm">{error} <Button variant="link" onClick={() => { reset(page); setRetry(retry + 1) }}>Refresh</Button></div>}
        {!result && !error && <LoadingState label="Loading Company Assets" size="compact" />}
        {result && !result.items.length && <p>{query ? "No matching images." : "No eligible images yet. Close this window to upload from your device."}</p>}
        <div className="grid min-h-0 grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3">
          {result?.items.map(item => (
            <button type="button" key={item.id} disabled={busy || selected.includes(item.id) || !urls[item.id]}
              className="min-w-0 rounded-xl border p-2 text-left hover:border-primary disabled:opacity-60"
              onClick={() => void choose(item)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" src={urls[item.id]} className="aspect-[4/3] w-full rounded-lg bg-stone-50 object-contain" />
              <span className="mt-2 block truncate text-sm font-medium" title={item.name}>{item.name}</span>
              <span className="text-xs text-muted-foreground">{selected.includes(item.id) ? "Already added" : sizeLabel(item.bytes)}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" disabled={busy || !page} onClick={() => reset(page-1)}>Previous</Button>
          <span className="text-sm" role="status">{busy ? "Adding…" : "Page " + (page+1)}</span>
          <Button variant="outline" disabled={busy || !result?.more} onClick={() => reset(page+1)}>Next</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
