"use client"

// Brand kit › Generated assets (owner 10 Dec): every image the crew made,
// grouped by campaign and task, so nothing generated is lost.
import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import { ChevronRightIcon, DownloadIcon, ImageIcon } from "lucide-react"
import { useBrandAssets, useSignedPaths, type AssetFile } from "@/lib/data/brand-assets"
import { formatDayTime } from "@/lib/time"
import { cn } from "@/lib/utils"

const PAGE = 12

export function BrandAssetsSection() {
  const { groups, total, loading } = useBrandAssets()
  const [closed, setClosed] = React.useState<Set<string>>(() => new Set())
  const [shown, setShown] = React.useState<Record<string, number>>({})
  const paths = groups.flatMap((g) => g.tasks.flatMap((t) => t.files.slice(0, shown[`${g.key}/${t.key}`] ?? PAGE).map((f) => f.path)))
  const urls = useSignedPaths(paths)
  const toggle = (key: string) => setClosed((s) => {
    const next = new Set(s)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  return (
    <section id="brand-assets" className="scroll-mt-4 rounded-xl border bg-card" data-testid="brand-assets">
      <div className="border-b px-4 py-3">
        <h2 className="text-[15px] font-semibold">Generated assets <span className="ml-1 text-[12.5px] font-normal text-faint">{total}</span></h2>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">Every image and video the crew made (post images, page-check screenshots, news videos), kept and grouped by campaign and task.</p>
      </div>
      {total === 0 ? (
        <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
          <ImageIcon className="size-5 text-faint" />
          <p className="text-[13px] text-muted-foreground">{loading ? <LoadingState label="Loading brand images" size="compact" /> : "No images yet. When Inky makes a post image or Penny checks a page, it shows up here."}</p>
        </div>
      ) : (
        <div className="divide-y">
          {groups.map((g) => (
            <div key={g.key}>
              <button onClick={() => toggle(g.key)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-accent/50" aria-expanded={!closed.has(g.key)}>
                <ChevronRightIcon className={cn("size-3.5 shrink-0 text-faint transition-transform", !closed.has(g.key) && "rotate-90")} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{g.label}</span>
                <span className="text-[12px] text-faint tabular-nums">{g.count}</span>
              </button>
              {!closed.has(g.key) && (
                <div className="space-y-4 px-4 pb-4">
                  {g.tasks.map((t) => {
                    const key = `${g.key}/${t.key}`
                    const limit = shown[key] ?? PAGE
                    return (
                      <div key={t.key}>
                        <h3 className="mb-2 flex items-center gap-2 text-[12.5px] font-medium text-muted-foreground">
                          <span className="truncate">{t.label}</span>
                          <span className="text-faint tabular-nums">{t.files.length}</span>
                        </h3>
                        <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
                          {t.files.slice(0, limit).map((f) => <AssetTile key={f.id} file={f} url={urls.get(f.path)} />)}
                        </ul>
                        {t.files.length > limit && (
                          <button onClick={() => setShown((s) => ({ ...s, [key]: limit + PAGE }))} className="mt-2 text-[12.5px] font-medium text-primary hover:underline">
                            Show {Math.min(PAGE, t.files.length - limit)} more
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function AssetTile({ file, url }: { file: AssetFile; url?: string }) {
  const label = file.kind === "browser-qa" ? "Page check" : file.kind === "video" ? "Video" : "Post image"
  return (
    <li className="group overflow-hidden rounded-lg border bg-muted/40">
      <a href={url} target="_blank" rel="noreferrer" className="block aspect-square bg-muted" title={file.name}>
        {url && file.kind === "video" ? (
          <video src={url} muted playsInline preload="metadata" className="size-full object-contain" />
        ) : url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={file.name} loading="lazy" className="size-full object-contain" />
        ) : <span className="grid size-full place-items-center"><ImageIcon className="size-5 text-faint" /></span>}
      </a>
      <div className="flex items-center gap-1 px-2 py-1.5">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11.5px] font-medium">{label}{file.created_by ? ` · ${file.created_by[0]!.toUpperCase()}${file.created_by.slice(1)}` : ""}</span>
          <span className="block truncate text-[11px] text-faint">{formatDayTime(file.created_at)}</span>
        </span>
        {url && <a href={url} download={file.name} aria-label={`Download ${file.name}`} className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent"><DownloadIcon className="size-3.5" /></a>}
      </div>
    </li>
  )
}
