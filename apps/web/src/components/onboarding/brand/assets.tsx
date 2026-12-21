import { useRef, useState, useEffect } from "react"
import { ImagePlus, Trash2, Check, Star, ChevronLeft, ChevronRight } from "lucide-react"
import type { PanelProps } from "./adapter"
import {
  changeImages,
  deleteImage,
  gallery,
  writeImage,
  type BrandImage,
  type MediaKind,
} from "./media"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { CompanyImagePicker } from "./company-image-picker"
import { AssetImage } from "./visual"

export function Assets({ p, update, company, compact, readOnly, onBusy, libraryUser }: PanelProps & {libraryUser?:string; company?:boolean; readOnly?:boolean; compact?:boolean; onBusy?: (busy: boolean) => void}) {
  const groups = gallery(p)
  const [picker, setPicker] = useState<MediaKind>()
  const [notice, setNotice] = useState<{ kind: MediaKind; message: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<number | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const slides = [...groups.logos, ...groups.images]
  const current = preview === null ? undefined : slides[preview]
  const currentKind = preview !== null && preview < groups.logos.length ? "logos" : "images"
  const currentIndex = (preview ?? 0) - (currentKind === "images" ? groups.logos.length : 0)
  function move(delta: number) {
    if (busy || preview === null) return
    setPreview((preview + delta + slides.length) % slides.length)
  }
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const change = async (kind: MediaKind, index: number, files: File[] = [], assetId?: string) => {
    if (busy) return
    setNotice(null)
    const setError = (message: string) => setNotice({ kind, message })
    setBusy(true)
    onBusy?.(true)
    const added: BrandImage[] = []
    const old = groups[kind][index]
    const capacity = old ? 1 : 3 - groups[kind].length
    let committed = false
    try {
      let items = groups[kind]
      if (!files.length) items = changeImages(items, index)
      for (const file of files.slice(0, capacity)) {
        const image: BrandImage = await writeImage(p, file)
        if (assetId) image.assetId = assetId
        added.push(image)
        if (!mounted.current) return
        items = changeImages(items, old ? index : items.length, image)
      }
      update({ gallery: { ...groups, [kind]: items } })
      committed = true
      if (files.length > capacity)
        setError(
          compact ? `Added ${capacity} of ${files.length}. The limit is 3 per group.` :
          "Added the first " +
            capacity +
            " of " +
            files.length +
            " files. Limit reached for " +
            (kind === "logos" ? "logos" : "brand images") +
            " (3/3). Remaining files were skipped.",
        )
      // Saved company files must remain readable if the editor cancels.
      if (!company || !old?.assetId) await deleteImage(p, old)
    } catch (err) {
      if (mounted.current)
        setError(
          err instanceof DOMException
            ? "Browser image storage is unavailable. Try a smaller file or check site permissions."
            : err instanceof Error
              ? err.message
              : "Could not change the image.",
        )
    } finally {
      if (!committed) await Promise.allSettled(added.map((image) => deleteImage(p, image)))
      if (mounted.current) { setBusy(false); onBusy?.(false) }
    }
  }
  function upload(kind: MediaKind, index: number, replace = false) {
    const what = kind === "logos" ? "logo" : "brand image"
    return (
      <label className="file-action inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-red-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-red-300 rounded-sm">
        <input
          type="file"
          multiple={!replace}
          className="sr-only"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          aria-label={replace ? "Replace " + what + " " + (index + 1) : "Add " + what}
          onChange={(e) => {
            const f = Array.from(e.target.files ?? [])
            e.target.value = ""
            if (f.length) void change(kind, index, f)
          }}
        />
        {!replace && <ImagePlus size={16} />}
        {replace ? "Replace" : "Add " + what}
      </label>
    )
  }
  function assetRow(kind: MediaKind, i: number, inViewer = false) {
    const items = groups[kind]
    const item = items[i]
    const logos = kind === "logos"
    return (
      <div className="asset-row" key={item.id}>
        {!inViewer && (
          <button
            type="button"
            className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-stone-100"
            aria-haspopup="dialog"
            aria-label={`Preview ${item.name}`}
            onClick={(event) => {
              opener.current = event.currentTarget
              setPreview(logos ? i : groups.logos.length + i)
            }}
          >
            <AssetImage project={p} file={item} contain={logos} />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium" title={item.name}>
            {item.name}{" "}{item.source && !inViewer ? <small title={item.source}>{item.source.split("/")[2]}</small> : null}
          </div>
          <div className="asset-actions flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {i === 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-800">
                <Check size={14} />
                {logos ? "Primary" : "Cover"}
              </span>
            ) : readOnly ? null : (
              <button
                type="button"
                disabled={busy}
                className="inline-flex items-center gap-1"
                onClick={() => {
                  if (inViewer) setPreview(logos ? 0 : groups.logos.length)
                  update({
                    gallery: { ...groups, [kind]: [item, ...items.filter((v) => v !== item)] },
                  })
                }}
              >
                <Star size={13} />
                {logos ? "Make primary" : "Use as cover"}
              </button>
            )}
            {!readOnly && upload(kind, i, true)}
          </div>
        </div>
        {!readOnly && <button
          type="button"
          disabled={busy}
          aria-label={"Remove " + (logos ? "logo " : "brand image ") + (i + 1)}
          onClick={() => {
            setPreview(null)
            void change(kind, i)
          }}
          className="rounded-lg p-2 text-stone-600 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 size={17} />
        </button>}
      </div>
    )
  }
  return (
    <div className={compact ? "studio-inline-images" : "studio-library grid min-w-0 gap-5"}>
      {picker && !readOnly && libraryUser && (
        <CompanyImagePicker
          company={p.organizationId}
          user={libraryUser}
          logo={picker === "logos"}
          selected={groups[picker].map(item => item.assetId)}
          onClose={() => setPicker(undefined)}
          onChoose={(file, id) => change(picker, groups[picker].length, [file], id)}
        />
      )}
      {!compact && !readOnly && (
      <p className="text-sm text-stone-600">
        Select up to 3 logos and 3 brand images. PNG, JPEG or WebP · 5 MB each. Use only images you have
        permission to use. {company ? "When you save, your team can find these images in Company Assets." : "Files upload to your project when you confirm."}
      </p>)}
      {!compact && busy && <span role="status">Checking image…</span>}
      {(["logos", "images"] as const).map((kind) => {
        const items = groups[kind],
          logos = kind === "logos"
        return (
          <section className="asset-group" key={kind}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>
                {logos ? "Logos" : "Brand images"} · {items.length}/3
              </strong>
              {readOnly ? null : items.length < 3 ? (
                <div className="flex flex-wrap items-center gap-3">
                  {libraryUser && (
                    <button type="button" disabled={busy} aria-haspopup="dialog"
                      aria-label={logos ? "Choose logo from Company Assets" : "Choose image from Company Assets"}
                      className="rounded-lg border bg-white px-3 py-2 text-xs font-semibold hover:bg-stone-50"
                      onClick={() => setPicker(kind)}>From Company Assets</button>
                  )}
                  {upload(kind, items.length)}
                </div>
              ) : !compact && <small>Limit reached</small>}
            </div>
            {!compact && notice?.kind === kind && (
              <div className="warning" role="alert">
                {notice.message}
              </div>
            )}
            {!compact && items.length === 0 && (
              <small>No {logos ? "logo" : "image"} selected. You can add one later.</small>
            )}
            {items.map((item, i) => {
              if (!compact) return assetRow(kind, i)
              return (
                <div key={item.id} className="studio-asset-control">
                  <button
                    type="button"
                    className="studio-asset-thumb"
                    aria-haspopup="dialog"
                    aria-label={`Preview ${item.name}${i === 0 ? logos ? ", primary logo" : ", cover image" : ""}`}
                    onClick={(event) => {
                      opener.current = event.currentTarget
                      setPreview(logos ? i : groups.logos.length + i)
                    }}
                  >
                    <AssetImage project={p} file={item} contain={logos} />
                    {i === 0 && <Check size={14} aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    className="studio-asset-remove"
                    aria-label={`Remove ${item.name}`}
                    disabled={busy}
                    onClick={() => change(kind, i)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              )
            })}
          </section>
        )
      })}
      {current && preview !== null && (
        <Dialog open onOpenChange={(open) => { if (!open) setPreview(null) }}>
          <DialogContent
            aria-describedby={undefined}
            className="studio-image-viewer"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              opener.current?.focus({ preventScroll: true })
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
              event.preventDefault()
              move(event.key === "ArrowLeft" ? -1 : 1)
            }}
          >
            <DialogTitle aria-live="polite" className="px-5 py-4 text-base">
              {currentKind === "logos" ? "Logo" : "Brand image"}
              <span className="ml-3 text-sm font-normal text-stone-500">{preview + 1} / {slides.length}</span>
            </DialogTitle>
            <div className="studio-viewer-stage">
              <AssetImage key={current.id} project={p} file={current} contain />
              {slides.length > 1 && (
                <>
                  <button type="button" aria-label="Previous image" disabled={busy} onClick={() => move(-1)}>
                    <ChevronLeft size={22} />
                  </button>
                  <button type="button" aria-label="Next image" disabled={busy} onClick={() => move(1)}>
                    <ChevronRight size={22} />
                  </button>
                </>
              )}
            </div>
            {assetRow(currentKind, currentIndex, true)}
            {notice && !busy && <p className="px-5 pb-3 text-sm text-red-700" role="alert">{notice.message}</p>}
          </DialogContent>
        </Dialog>
      )}
      {compact && (
        <div className="studio-image-hint">
          <span style={{ visibility: busy || notice ? "hidden" : "visible" }}>
            Use images you have permission to share. PNG, JPG or WebP · 5 MB each.
          </span>
          <span role="status">{busy ? "Checking image…" : null}</span>
          {!busy && notice && <span role="alert">{notice.message}</span>}
        </div>
      )}
    </div>
  )
}
