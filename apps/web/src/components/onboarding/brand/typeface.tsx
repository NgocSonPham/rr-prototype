"use client"

import { useEffect, useState } from "react"
import { assetRequest } from "@/lib/data/assets"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { BrandStudioState } from "./studio-engine"
import { googleFamily, posterFont } from "./poster-font"

type Source = BrandStudioState["typeface"]
type Context = { user?: string; company: string }
const scope = ({ user, company }: Context) => ({
  user: user ?? "",
  company,
  library: "company" as const,
  project: null,
})
const alias = (id: string) => "RRAsset-" + id

async function google(name: string) {
  const family = googleFamily(name)
  const href =
    "https://fonts.googleapis.com/css2?family=" +
    encodeURIComponent(family).replaceAll("%20", "+") +
    "&display=swap"
  if (!Array.from(document.styleSheets).some((sheet) => sheet.href === href)) {
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href = href
    await new Promise<void>((resolve, reject) => {
      link.onload = () => resolve()
      link.onerror = () => {
        link.remove()
        reject(Error("Check the family name and your Google Fonts connection."))
      }
      document.head.appendChild(link)
    })
  }
  if (!(await document.fonts.load('16px "' + family + '"', "Aa 01")).length)
    throw Error("This family could not be loaded.")
}

async function register(id: string, bytes: ArrayBuffer) {
  const face = await new FontFace(alias(id), bytes).load()
  document.fonts.add(face)
}

export function useTypeface({ user, company }: Context, name: string, source: Source) {
  const [failed, setFailed] = useState(false)
  const id = source?.kind === "upload" ? source.assetId : undefined
  const kind = source?.kind
  useEffect(() => {
    let active = true
    async function load() {
      setFailed(false)
      if (kind === "google") await google(name)
      if (!id || Array.from(document.fonts).some((face) => face.family === alias(id))) return
      const { urls } = await assetRequest<{ urls: Record<string, string> }>(
        scope({ user, company }),
        "sign",
        { ids: [id] },
      )
      if (!urls[id]) throw Error()
      const response = await fetch(urls[id])
      if (!response.ok) throw Error()
      await register(id, await response.arrayBuffer())
    }
    load().catch(() => {
      if (active) setFailed(true)
    })
    return () => {
      active = false
    }
  }, [user, company, id, kind, name])
  return { stack: posterFont(id ? alias(id) : name), failed }
}

export function TypefacePicker({
  user,
  company,
  select,
  busy,
  onBusy,
}: Context & {
  select: (name: string, source: Source) => void
  busy: boolean
  onBusy: (value: boolean) => void
}) {
  const [query, setQuery] = useState("")
  const [error, setError] = useState("")
  async function preview(file?: File) {
    onBusy(true)
    setError("")
    try {
      if (file) {
        const ext = file.name.split(".").pop()?.toLowerCase()
        if (!ext || !["ttf", "otf", "woff", "woff2"].includes(ext) || !file.size || file.size > 5242880)
          throw Error("Choose a TTF, OTF, WOFF or WOFF2 file up to 5 MB.")
        const data = await file.arrayBuffer()
        const face = await new FontFace("RRPreview", data).load().catch(() => {
          throw Error("This font could not be read. Try a different file.")
        })
        const { id } = await assetRequest<{ id: string }>(scope({ user, company }), "upload", {
          file: new File([data], file.name, { type: "font/" + ext }),
          category: "Document",
          tags: "Brand Kit, Font",
        })
        face.family = alias(id)
        document.fonts.add(face)
        select(file.name.slice(0, file.name.lastIndexOf(".")), { kind: "upload", assetId: id })
        setQuery("")
      } else {
        const family = googleFamily(query)
        await google(family)
        select(family, { kind: "google" })
        setQuery("")
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the font.")
    } finally {
      onBusy(false)
    }
  }
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor="google-family">
          Google Fonts
        </label>
        <div className="flex gap-2">
          <Input
            id="google-family"
            disabled={busy}
            placeholder="Name or specimen link"
            list="google-families"
            value={query}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                void preview()
              }
            }}
            onChange={(e) => setQuery(e.target.value)}
          />
          <datalist id="google-families">
            {[
              "Roboto",
              "Montserrat",
              "Playfair Display",
              "Open Sans",
              "DM Sans",
              "Poppins",
              "Manrope",
              "Nunito",
              "Noto Sans",
              "Oswald",
              "Merriweather",
              "Source Serif 4",
            ].map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !query.trim()}
            onClick={() => void preview()}
          >
            Preview
          </Button>
        </div>
        <a className="text-xs underline" target="_blank" rel="noreferrer" href="https://fonts.google.com/">
          Browse Google Fonts
        </a>
      </div>
      <label className="grid min-w-0 gap-2 text-sm font-medium">
        Upload a font
        <Input
          type="file"
          accept=".ttf,.otf,.woff,.woff2"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ""
            if (file) void preview(file)
          }}
        />
        <span className="text-xs font-normal text-neutral-600">
          TTF, OTF, WOFF or WOFF2 · 5 MB max. Use licensed fonts. Uploads are stored in Company Assets.
        </span>
      </label>
      {busy && <small role="status">Loading font…</small>}
      {error && (
        <small role="alert" className="text-red-700">
          {error}
        </small>
      )}
    </div>
  )
}
